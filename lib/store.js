// @ts-check
import { readFileSync, writeFileSync, existsSync, promises } from 'fs'
import { join } from 'path'

import {
    initAuthCreds,
    BufferJSON,
    proto,
    isJidBroadcast,
    isJidGroup,
    WAMessageStubType,
    updateMessageWithReceipt,
    updateMessageWithReaction,
    useMultiFileAuthState as baileysMultiFileAuthState
} from '@whiskeysockets/baileys'

var TIME_TO_DATA_STALE = 5 * 60 * 1000

function makeInMemoryStore() {
    var chats = {}
    var messages = {}
    var state = { connection: 'close' }
    var lidMapping = new Map()
    var pnMapping = new Map()

    function loadMessage(jid, id = null, fromMe = null) {
        var message = null
        if (jid && !id) {
            id = jid
            var filter = (m) => {
                if (m.key?.id != id) return false
                if (fromMe !== null && m.key?.fromMe !== fromMe) return false
                return true
            }
            var messageFind = Object.entries(messages).find(([, msgs]) => msgs.find(filter))
            message = messageFind?.[1]?.find(filter)
        } else {
            jid = jid?.decodeJid?.()
            if (!(jid in messages)) return null
            message = messages[jid].find(m => {
                if (m.key.id != id) return false
                if (fromMe !== null && m.key?.fromMe !== fromMe) return false
                return true
            })
        }
        return message ? message : null
    }

    async function fetchGroupMetadata(jid, groupMetadata) {
        jid = jid?.decodeJid?.()
        if (!isJidGroup(jid)) return
        if (!(jid in chats)) return chats[jid] = { id: jid }
        var isRequiredToUpdate = !chats[jid].metadata || Date.now() - (chats[jid].lastfetch || 0) > TIME_TO_DATA_STALE
        if (isRequiredToUpdate) {
            var metadata = await groupMetadata?.(jid)
            if (metadata) Object.assign(chats[jid], { subject: metadata.subject, lastfetch: Date.now(), metadata })
        }
        return chats[jid].metadata
    }

    function fetchMessageReceipts(id) {
        var msg = loadMessage(id)
        return msg ? msg.userReceipt : null
    }

    async function fetchImageUrl(jid, profilePictureUrl) {
        jid = jid?.decodeJid?.()
        if (!(jid in chats)) return chats[jid] = { id: jid }
        if (!chats[jid].imgUrl) {
            var url = await profilePictureUrl(jid, 'image').catch(() => './src/avatar_contact.png')
            if (url) chats[jid].imgUrl = url
        }
        return chats[jid].imgUrl
    }

    function getContact(jid) {
        jid = jid?.decodeJid?.()
        if (jid?.endsWith('@lid')) {
            var pn = lidMapping.get(jid)
            if (pn && pn in chats) return chats[pn]
        }
        return (jid in chats) ? chats[jid] : null
    }

    function resolveJid(jid) {
        if (!jid) return jid
        if (jid.endsWith('@lid')) return lidMapping.get(jid) || jid
        if (jid.endsWith('@s.whatsapp.net')) return jid
        return jid
    }

    function resolvePhone(jid) {
        if (!jid) return jid
        if (jid.endsWith('@lid')) {
            var pn = lidMapping.get(jid)
            return pn || jid
        }
        return jid
    }

    var upsertMessage = (jid, message, type = 'append') => {
        jid = jid?.decodeJid?.()
        if (!(jid in messages)) messages[jid] = []
        delete message.message?.messageContextInfo
        delete message.message?.senderKeyDistributionMessage
        var msg = loadMessage(jid, message.key.id, message.key.fromMe)
        if (msg) Object.assign(msg, message)
        else type == 'append' ? messages[jid].push(message) : messages[jid].splice(0, 0, message)
    }

    function bind(ev, opts = { groupMetadata: () => null }) {
        ev.on('connection.update', update => { Object.assign(state, update) })

        ev.on('lid-mapping.update', (update) => {
            if (Array.isArray(update)) {
                for (const item of update) {
                    if (item.lid && item.pn) {
                        lidMapping.set(item.lid, item.pn)
                        pnMapping.set(item.pn, item.lid)
                    }
                }
            } else if (update && typeof update === 'object') {
                for (const [lid, pn] of Object.entries(update)) {
                    if (lid.endsWith('@lid') && typeof pn === 'string') {
                        lidMapping.set(lid, pn)
                        pnMapping.set(pn, lid)
                    }
                }
            }
        })

        ev.on('contacts.set', function store(contactsSet) {
            for (var contact of contactsSet.contacts) {
                var id = contact.id?.decodeJid?.()
                if (!id) continue
                if (contact.lid && contact.phoneNumber) {
                    lidMapping.set(contact.lid, contact.phoneNumber)
                    pnMapping.set(contact.phoneNumber, contact.lid)
                }
                chats[id] = Object.assign(chats[id] || {}, { ...contact, isContact: true })
            }
        })

        ev.on('chats.set', function store(chatsSet) {
            for (var chat of chatsSet.chats) {
                var id = chat.id?.decodeJid?.()
                if (!id) continue
                if (!(id in chats)) chats[id] = { ...chat, isChats: true, ...(chat.name ? { name: chat.name } : {}) }
                if (chat.name) chats[id].name = chat.name
            }
        })

        ev.on('messages.set', function store(messagesSet) {
            for (var message of messagesSet.messages) {
                var jid = message.key.remoteJid?.decodeJid?.()
                if (!jid || isJidBroadcast(jid)) continue
                if (!(jid in messages)) messages[jid] = []
                upsertMessage(jid, proto.WebMessageInfo.create(message), 'prepend')
            }
        })

        ev.on('contacts.update', function store(contactsUpdate) {
            for (var contact of contactsUpdate) {
                var id = contact.id?.decodeJid?.()
                if (!id) continue
                if (contact.lid && contact.phoneNumber) {
                    lidMapping.set(contact.lid, contact.phoneNumber)
                    pnMapping.set(contact.phoneNumber, contact.lid)
                }
                chats[id] = Object.assign(chats[id] || {}, { id, ...contact, isContact: true })
            }
        })

        ev.on('chats.upsert', async function store(chatsUpsert) {
            await Promise.all(chatsUpsert.map(async (chat) => {
                var id = chat.id?.decodeJid?.()
                if (!id || isJidBroadcast(id)) return
                if (!(id in chats)) chats[id] = { id, ...chat, isChats: true }
                Object.assign(chats[id], { ...chat, isChats: true })
                if (isJidGroup(id) && !chats[id].metadata) Object.assign(chats[id], { metadata: await fetchGroupMetadata(id, opts.groupMetadata) })
            }))
        })

        ev.on('chats.update', function store(chatsUpdate) {
            for (var chat of chatsUpdate) {
                var id = chat.id?.decodeJid?.()
                if (!id) continue
                if (!(id in chats)) chats[id] = { id, ...chat, isChats: true }
                if (chat.unreadCount) chat.unreadCount += chats[id].unreadCount || 0
                Object.assign(chats[id], { id, ...chat, isChats: true })
            }
        })

        ev.on('presence.update', function store(presenceUpdate) {
            var id = presenceUpdate.id?.decodeJid?.()
            if (!id) return
            if (!(id in chats)) chats[id] = { id, isContact: true }
            Object.assign(chats[id], presenceUpdate)
        })

        ev.on('messages.upsert', function store(messagesUpsert) {
            var { messages: newMessages, type } = messagesUpsert
            if (type == 'append' || type == 'notify') {
                for (var msg of newMessages) {
                    var jid = msg.key.remoteJid?.decodeJid?.()
                    if (!jid || isJidBroadcast(jid)) continue
                    if (msg.messageStubType == WAMessageStubType.CIPHERTEXT) continue
                    if (!(jid in messages)) messages[jid] = []
                    upsertMessage(jid, proto.WebMessageInfo.create(msg))
                    if (type === 'notify' && !(jid in chats)) ev.emit('chats.upsert', [{ id: jid, conversationTimestamp: msg.messageTimestamp, unreadCount: 1, name: msg.pushName || msg.verifiedBizName }])
                }
            }
        })

        ev.on('messages.update', function store(messagesUpdate) {
            for (var message of messagesUpdate) {
                var jid = message.key.remoteJid?.decodeJid?.()
                if (!jid || isJidBroadcast(jid)) continue
                var id = message.key.id
                if (!(jid in messages)) messages[jid] = []
                var msg = loadMessage(jid, id, message.key.fromMe)
                if (!msg) return
                if (message.update.messageStubType == WAMessageStubType.REVOKE) continue
                var msgIndex = messages[jid].findIndex(m => {
                    if (m.key.id !== id) return false
                    if (message.key.fromMe !== undefined && m.key.fromMe !== message.key.fromMe) return false
                    return true
                })
                if (msgIndex !== -1) Object.assign(messages[jid][msgIndex], message.update)
            }
        })

        ev.on('groups.update', async function store(groupsUpdate) {
            await Promise.all(groupsUpdate.map(async (group) => {
                var id = group.id?.decodeJid?.()
                if (!id || !isJidGroup(id)) return
                if (!(id in chats)) chats[id] = { id, ...group, isChats: true }
                if (!chats[id].metadata) Object.assign(chats[id], { metadata: await fetchGroupMetadata(id, opts.groupMetadata) })
                Object.assign(chats[id].metadata, group)
            }))
        })

        ev.on('group-participants.update', async function store(groupParticipantsUpdate) {
            var id = groupParticipantsUpdate.id?.decodeJid?.()
            if (!id || !isJidGroup(id)) return
            if (!(id in chats) || !chats[id].metadata) Object.assign(chats[id], { metadata: await fetchGroupMetadata(id, opts.groupMetadata) })
            var metadata = chats[id].metadata
            if (!metadata) return
            switch (groupParticipantsUpdate.action) {
                case 'add': metadata.participants.push(...groupParticipantsUpdate.participants.map(id => ({ id, admin: null }))); break
                case 'demote': case 'promote':
                    for (var participant of metadata.participants) if (groupParticipantsUpdate.participants.includes(participant.id)) participant.admin = groupParticipantsUpdate.action === 'promote' ? 'admin' : null
                    break
                case 'remove': metadata.participants = metadata.participants.filter(p => !groupParticipantsUpdate.participants.includes(p.id)); break
            }
            Object.assign(chats[id], { metadata })
        })

        ev.on('message-receipt.update', function store(messageReceiptUpdate) {
            for (var { key, receipt } of messageReceiptUpdate) {
                var jid = key.remoteJid?.decodeJid?.()
                if (!jid) continue
                if (!(jid in messages)) messages[jid] = []
                var msg = loadMessage(jid, key.id, key.fromMe)
                if (!msg) return
                updateMessageWithReceipt(msg, receipt)
            }
        })

        ev.on('messages.reaction', function store(reactions) {
            for (var { key, reaction } of reactions) {
                var jid = key.remoteJid?.decodeJid?.()
                if (!jid) continue
                var msg = loadMessage(jid, key.id, key.fromMe)
                if (!msg) return
                updateMessageWithReaction(msg, reaction)
            }
        })
    }

    function toJSON() { return { chats, messages, lidMapping: Object.fromEntries(lidMapping) } }
    function fromJSON(json) {
        Object.assign(chats, json.chats || {})
        for (var jid in json.messages || {}) {
            messages[jid] = json.messages[jid]
                .map(m => m && proto.WebMessageInfo.create(m))
                .filter(m => m && m.messageStubType != WAMessageStubType.CIPHERTEXT)
        }
        if (json.lidMapping) {
            for (const [lid, pn] of Object.entries(json.lidMapping)) {
                lidMapping.set(lid, pn)
                pnMapping.set(pn, lid)
            }
        }
    }
    function writeToFile(path) { writeFileSync(path, JSON.stringify(toJSON(), (key, value) => key == 'isChats' ? undefined : value, 2)) }
    function readFromFile(path) { if (existsSync(path)) fromJSON(JSON.parse(readFileSync(path, { encoding: 'utf-8' }))) }

    return {
        chats, messages, state, lidMapping, pnMapping,
        loadMessage, fetchGroupMetadata, fetchMessageReceipts,
        fetchImageUrl, getContact, resolveJid, resolvePhone,
        bind, writeToFile, readFromFile, toJSON, fromJSON
    }
}

function JSONreplacer(key, value) {
    if (value == null) return
    return BufferJSON.replacer(key, value)
}
var fixFileName = (file) => file?.replace(/\//g, '__')?.replace(/:/g, '-')

var useMultiFileAuthState = baileysMultiFileAuthState || async function useMultiFileAuthState(folder) {
    var writeData = (data, file) => promises.writeFile(join(folder, fixFileName(file)), JSON.stringify(data, JSONreplacer))
    var readData = async (file) => {
        try {
            return JSON.parse(await promises.readFile(join(folder, fixFileName(file)), { encoding: 'utf-8' }), BufferJSON.reviver)
        } catch { return null }
    }
    var removeData = async (file) => {
        try { await promises.unlink(join(folder, fixFileName(file))) } catch {}
    }
    var folderInfo = await promises.stat(folder).catch(() => {})
    if (folderInfo) {
        if (!folderInfo.isDirectory()) throw new Error(`found something that is not a directory at ${folder}`)
    } else await promises.mkdir(folder, { recursive: true })
    var creds = await readData('creds.json') || initAuthCreds()
    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    var data = {}
                    await Promise.all(ids.map(async id => {
                        var value = await readData(`${type}-${id}.json`)
                        if (type === 'app-state-sync-key') value = proto.AppStateSyncKeyData.fromObject(value)
                        data[id] = value
                    }))
                    return data
                },
                set: async (data) => {
                    var tasks = []
                    for (var category in data) for (var id in data[category]) {
                        var value = data[category][id]
                        var file = `${category}-${id}.json`
                        tasks.push(value ? writeData(value, file) : removeData(file))
                    }
                    await Promise.all(tasks)
                }
            }
        },
        saveCreds: () => writeData(creds, 'creds.json')
    }
}

var KEY_MAP = {
    'pre-key': 'preKeys',
    'session': 'sessions',
    'sender-key': 'senderKeys',
    'app-state-sync-key': 'appStateSyncKeys',
    'app-state-sync-version': 'appStateVersions',
    'sender-key-memory': 'senderKeyMemory',
    'lid-mapping': 'lidMappings',
    'device-list': 'deviceLists',
    'tctoken': 'tctokens'
}

var useMemoryAuthState = function useMemoryAuthState() {
    var creds = initAuthCreds(), keys = {}

    return {
        state: {
            creds,
            keys: {
                get: (type, ids) => {
                    var key = KEY_MAP[type]
                    if (!key) return {}
                    return ids.reduce((dict, id) => {
                        var value = keys[key]?.[id]
                        if (value) {
                            if (type === 'app-state-sync-key') value = proto.AppStateSyncKeyData.fromObject(value)
                            dict[id] = value
                        }
                        return dict
                    }, {})
                },
                set: (data) => {
                    for (var _key in data) {
                        var key = KEY_MAP[_key]
                        if (!key) continue
                        keys[key] = keys[key] || {}
                        Object.assign(keys[key], data[_key])
                    }
                }
            }
        },
        saveCreds: () => undefined
    }
}

export default {
    makeInMemoryStore,
    useMultiFileAuthState,
    useMemoryAuthState,
    fixFileName,
    JSONreplacer,
    KEY_MAP
}
