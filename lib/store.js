// @ts-check
import {
	readFileSync,
	writeFileSync,
	existsSync,
	promises
} from 'fs'
import {
	join
} from 'path'
import { createRequire } from 'module'

// ✅ proto tidak tersedia sebagai named export ESM di @whiskeysockets/baileys
const _require = createRequire(import.meta.url)
const { proto } = _require('@whiskeysockets/baileys')

// ✅ Named exports langsung (ESM) — tidak pakai pola `.default || ...` yang rapuh
import {
	initAuthCreds,
	BufferJSON,
	isJidBroadcast,
	isJidGroup,
	WAMessageStubType,
	updateMessageWithReceipt,
	updateMessageWithReaction,
	useMultiFileAuthState as baileysMultiFileAuthState
} from '@whiskeysockets/baileys'

var TIME_TO_DATA_STALE = 5 * 60 * 1000

function makeInMemoryStore() {
	/** @type {{ [jid: string]: any }} */
	var chats = {}
	/** @type {{ [jid: string]: import('@whiskeysockets/baileys').proto.WebMessageInfo[] }} */
	var messages = {}
	/** @type {import('@whiskeysockets/baileys').ConnectionState} */
	var state = {
		connection: 'close'
	}

	/**
	 * @param {string} jid
	 * @param {string|null|void} id
	 */
	function loadMessage(jid, id = null) {
		var message = null
		if (jid && !id) {
			id = jid
			/** @type {(m: import('@whiskeysockets/baileys').proto.WebMessageInfo) => Boolean} */
			var filter = (m) => m.key?.id == id
			var messageFind = Object.entries(messages)
				.find(([, msgs]) => {
					return msgs.find(filter)
				})
			message = messageFind?.[1]?.find(filter)
		} else {
			// @ts-ignore
			jid = jid?.decodeJid?.()
			if (!jid || !(jid in messages)) return null
			message = messages[jid].find(m => m.key?.id == id)
		}
		return message ? message : null
	}

	/**
	 * @param {string} jid
	 * @param {(jid: string) => Promise<import('@whiskeysockets/baileys').GroupMetadata> | null} groupMetadata
	 */
	async function fetchGroupMetadata(jid, groupMetadata) {
		// @ts-ignore
		jid = jid?.decodeJid?.()
		if (!jid || !isJidGroup(jid)) return null
		if (!(jid in chats)) chats[jid] = { id: jid }
		var isRequiredToUpdate = !chats[jid].metadata || Date.now() - (chats[jid].lastfetch || 0) > TIME_TO_DATA_STALE
		if (isRequiredToUpdate) {
			var metadata = await groupMetadata?.(jid)
			if (metadata) Object.assign(chats[jid], {
				subject: metadata.subject,
				lastfetch: Date.now(),
				metadata
			})
		}
		// ✅ Return metadata, bukan objek chat
		return chats[jid].metadata || null
	}

	/** @param {string} id */
	function fetchMessageReceipts(id) {
		var msg = loadMessage(id)
		if (!msg) return null
		return msg.userReceipt
	}

	/**
	 * @param {string} jid
	 * @param {(jid: string, type?: 'preview' | 'image', timeoutMs?: number) => Promise<string>} profilePictureUrl
	 */
	async function fetchImageUrl(jid, profilePictureUrl) {
		// @ts-ignore
		jid = jid?.decodeJid?.()
		if (!jid) return null
		if (!(jid in chats)) chats[jid] = { id: jid }
		if (!chats[jid].imgUrl) {
			var url = await profilePictureUrl?.(jid, 'image').catch(() => './src/avatar_contact.png')
			if (url) chats[jid].imgUrl = url
		}
		// ✅ Return URL, bukan objek chat
		return chats[jid].imgUrl
	}

	/**
	 * @param {string} jid
	 */
	function getContact(jid) {
		// @ts-ignore
		jid = jid?.decodeJid?.()
		if (!jid || !(jid in chats)) return null
		return chats[jid]
	}

	/**
	 * @param {string} jid
	 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} message
	 * @param {'append'|'prepend'} [type]
	 */
	var upsertMessage = (jid, message, type = 'append') => {
		// @ts-ignore
		jid = jid?.decodeJid?.()
		if (!jid || !message || !message.key) return
		if (!(jid in messages)) messages[jid] = []

		// Clean message
		if (message.message) {
			delete message.message.messageContextInfo
			delete message.message.senderKeyDistributionMessage
		}

		var msg = loadMessage(jid, message.key.id)
		if (msg) {
			Object.assign(msg, message)
		} else {
			if (type == 'append') messages[jid].push(message)
			else messages[jid].splice(0, 0, message)
		}
	}

	/**
	 * @param {import('@whiskeysockets/baileys').BaileysEventEmitter} ev
	 * @param {{ groupMetadata: (jid: string, minimal?: boolean) => Promise<import('@whiskeysockets/baileys').GroupMetadata> | null }} opts
	 */
	function bind(ev, opts = { groupMetadata: () => null }) {
		ev.on('connection.update', update => {
			Object.assign(state, update)
		})

		ev.on('chats.set', function store(chatsSet) {
			for (var chat of chatsSet.chats || []) {
				// @ts-ignore
				var id = chat.id?.decodeJid?.()
				if (!id) continue
				if (!(id in chats)) chats[id] = {
					...chat,
					isChats: true,
					...(chat.name ? { name: chat.name } : {})
				}
				if (chat.name) chats[id].name = chat.name
			}
		})

		ev.on('contacts.set', function store(contactsSet) {
			for (var contact of contactsSet.contacts || []) {
				// @ts-ignore
				var id = contact.id?.decodeJid?.()
				if (!id) continue
				chats[id] = Object.assign(chats[id] || {}, {
					...contact,
					isContact: true
				})
			}
		})

		ev.on('messages.set', function store(messagesSet) {
			for (var message of messagesSet.messages || []) {
				// @ts-ignore
				var jid = message.key?.remoteJid?.decodeJid?.()
				if (!jid || isJidBroadcast(jid)) continue
				if (!(jid in messages)) messages[jid] = []
				upsertMessage(jid, proto.WebMessageInfo.fromObject(message), 'prepend')
			}
		})

		ev.on('contacts.update', function store(contactsUpdate) {
			for (var contact of contactsUpdate || []) {
				// @ts-ignore
				var id = contact.id?.decodeJid?.()
				if (!id) continue
				chats[id] = Object.assign(chats[id] || {}, {
					id,
					...contact,
					isContact: true
				})
			}
		})

		ev.on('chats.upsert', async function store(chatsUpsert) {
			await Promise.all((chatsUpsert || []).map(async (chat) => {
				// @ts-ignore
				var id = chat.id?.decodeJid?.()
				if (!id || isJidBroadcast(id)) return
				if (!(id in chats)) chats[id] = {
					id,
					...chat,
					isChats: true
				}
				var isGroup = isJidGroup(id)
				Object.assign(chats[id], {
					...chat,
					isChats: true
				})
				if (isGroup && !chats[id].metadata) Object.assign(chats[id], {
					metadata: await fetchGroupMetadata(id, opts.groupMetadata)
				})
			}))
		})

		ev.on('chats.update', function store(chatsUpdate) {
			for (var chat of chatsUpdate || []) {
				// @ts-ignore
				var id = chat.id?.decodeJid?.()
				if (!id) continue
				if (!(id in chats)) chats[id] = {
					id,
					...chat,
					isChats: true
				}
				if (chat.unreadCount) chat.unreadCount += chats[id].unreadCount || 0
				Object.assign(chats[id], {
					id,
					...chat,
					isChats: true
				})
			}
		})

		ev.on('presence.update', function store(presenceUpdate) {
			// @ts-ignore
			var id = presenceUpdate.id?.decodeJid?.()
			if (!id) return
			if (!(id in chats)) chats[id] = {
				id,
				isContact: true
			}
			Object.assign(chats[id], presenceUpdate)
		})

		ev.on('messages.upsert', function store(messagesUpsert) {
			var { messages: newMessages, type } = messagesUpsert
			switch (type) {
				case 'append':
				case 'notify':
					for (var msg of newMessages || []) {
						// @ts-ignore
						var jid = msg.key?.remoteJid?.decodeJid?.()
						if (!jid || isJidBroadcast(jid)) continue

						if (msg.messageStubType == WAMessageStubType.CIPHERTEXT) continue
						if (!(jid in messages)) messages[jid] = []
						upsertMessage(jid, proto.WebMessageInfo.fromObject(msg))

						if (type === 'notify' && !(jid in chats))
							ev.emit('chats.upsert', [{
								id: jid,
								conversationTimestamp: msg.messageTimestamp,
								unreadCount: 1,
								name: msg.pushName || msg.verifiedBizName,
							}])
					}
					break
			}
		})

		ev.on('messages.update', function store(messagesUpdate) {
			for (var message of messagesUpdate || []) {
				// @ts-ignore
				var jid = message.key?.remoteJid?.decodeJid?.()
				if (!jid || isJidBroadcast(jid)) continue
				var id = message.key?.id
				if (!id) continue
				if (!(jid in messages)) messages[jid] = []
				var msg = loadMessage(jid, id)
				// ✅ Ganti `return` jadi `continue` agar loop lanjut
				if (!msg) continue
				if (message.update?.messageStubType == WAMessageStubType.REVOKE) continue
				var msgIndex = messages[jid].findIndex(m => m.key?.id === id)
				if (msgIndex === -1) continue
				Object.assign(messages[jid][msgIndex], message.update)
			}
		})

		ev.on('groups.update', async function store(groupsUpdate) {
			await Promise.all((groupsUpdate || []).map(async (group) => {
				// @ts-ignore
				var id = group.id?.decodeJid?.()
				if (!id) return
				if (!isJidGroup(id)) return
				if (!(id in chats)) chats[id] = {
					id,
					...group,
					isChats: true
				}
				if (!chats[id].metadata) Object.assign(chats[id], {
					metadata: await fetchGroupMetadata(id, opts.groupMetadata)
				})
				// ✅ Guard: metadata bisa null
				if (chats[id].metadata) Object.assign(chats[id].metadata, group)
			}))
		})

		ev.on('group-participants.update', async function store(groupParticipantsUpdate) {
			// @ts-ignore
			var id = groupParticipantsUpdate.id?.decodeJid?.()
			if (!id || !isJidGroup(id)) return
			if (!(id in chats) || !chats[id].metadata) {
				chats[id] = chats[id] || { id }
				chats[id].metadata = await fetchGroupMetadata(id, opts.groupMetadata)
			}
			var metadata = chats[id].metadata
			if (!metadata) return console.log(`Try to update group ${id} but metadata not found in 'group-participants.update'`)
			if (!Array.isArray(metadata.participants)) metadata.participants = []

			switch (groupParticipantsUpdate.action) {
				case 'add':
					metadata.participants.push(...groupParticipantsUpdate.participants.map(id => ({
						id,
						admin: null
					})))
					break
				case 'demote':
				case 'promote':
					for (var participant of metadata.participants)
						if (groupParticipantsUpdate.participants.includes(participant.id))
							participant.admin = groupParticipantsUpdate.action === 'promote' ? 'admin' : null
					break
				case 'remove':
					metadata.participants = metadata.participants.filter(p => !groupParticipantsUpdate.participants.includes(p.id))
					break
			}

			Object.assign(chats[id], { metadata })
		})

		ev.on('message-receipt.update', function store(messageReceiptUpdate) {
			for (var { key, receipt } of messageReceiptUpdate || []) {
				// @ts-ignore
				var jid = key?.remoteJid?.decodeJid?.()
				if (!jid) continue
				var id = key?.id
				if (!id) continue
				if (!(jid in messages)) messages[jid] = []
				var msg = loadMessage(jid, id)
				// ✅ Ganti `return` jadi `continue`
				if (!msg) continue
				updateMessageWithReceipt(msg, receipt)
			}
		})

		ev.on('messages.reaction', function store(reactions) {
			for (var { key, reaction } of reactions || []) {
				// @ts-ignore
				var jid = key?.remoteJid?.decodeJid?.()
				if (!jid) continue
				var msg = loadMessage(jid, key?.id)
				// ✅ Ganti `return` jadi `continue`
				if (!msg) continue
				updateMessageWithReaction(msg, reaction)
			}
		})
	}

	function toJSON() {
		return { chats, messages }
	}

	function fromJSON(json) {
		if (!json) return
		Object.assign(chats, json.chats || {})
		for (var jid in json.messages || {}) {
			var arr = json.messages[jid]
			if (!Array.isArray(arr)) continue
			messages[jid] = arr
				.map(m => m && proto.WebMessageInfo.fromObject(m))
				.filter(m => m && m.messageStubType != WAMessageStubType.CIPHERTEXT)
		}
	}

	/** @param {string} path */
	function writeToFile(path) {
		try {
			writeFileSync(path, JSON.stringify(toJSON(), (key, value) => key == 'isChats' ? undefined : value, 2))
		} catch (e) {
			console.error('[store] gagal writeToFile:', e.message)
		}
	}

	/** @param {string} path */
	function readFromFile(path) {
		if (!existsSync(path)) return
		try {
			var result = JSON.parse(readFileSync(path, { encoding: 'utf-8' }))
			fromJSON(result)
		} catch (e) {
			console.error('[store] gagal readFromFile:', e.message)
		}
	}

	return {
		chats,
		messages,
		state,

		loadMessage,
		fetchGroupMetadata,
		fetchMessageReceipts,
		fetchImageUrl,
		getContact,

		bind,
		writeToFile,
		readFromFile
	}
}

function JSONreplacer(key, value) {
	// ✅ Delegasikan sepenuhnya ke BufferJSON.replacer, jangan potong `null` di depan
	return BufferJSON.replacer(key, value)
}

var fixFileName = (file) => String(file).replace(/\//g, '__').replace(/:/g, '-')

/**
 * @typedef {typeof baileysMultiFileAuthState} MultiFileAuthStateStore
 */
/** @type {MultiFileAuthStateStore} */
var useMultiFileAuthState = baileysMultiFileAuthState ||
	async function useMultiFileAuthState(folder) {
		var writeData = (data, file) => {
			return promises.writeFile(join(folder, fixFileName(file)), JSON.stringify(data, JSONreplacer))
		}

		var readData = async (file) => {
			try {
				var data = await promises.readFile(join(folder, fixFileName(file)), { encoding: 'utf-8' })
				if (data === null || data === undefined) return null
				return JSON.parse(data, BufferJSON.reviver)
			} catch (error) {
				return null
			}
		}

		var removeData = async (file) => {
			try {
				// ✅ Perbaikan: pakai join(folder, ...) seperti writeData/readData
				await promises.unlink(join(folder, fixFileName(file)))
			} catch {}
		}

		var folderInfo = await promises.stat(folder).catch(() => {})
		if (folderInfo) {
			if (!folderInfo.isDirectory()) {
				throw new Error(`found something that is not a directory at ${folder}, either delete it or specify a different location`)
			}
		} else {
			await promises.mkdir(folder, { recursive: true })
		}

		var creds = await readData('creds.json') || initAuthCreds()

		return {
			state: {
				creds,
				keys: {
					get: async (type, ids) => {
						var data = {}
						await Promise.all(
							ids.map(async id => {
								var value = await readData(`${type}-${id}.json`)
								if (type === 'app-state-sync-key' && value) {
									value = proto.AppStateSyncKeyData.fromObject(value)
								}
								data[id] = value
							})
						)
						return data
					},
					set: async (data) => {
						var tasks = []
						for (var category in data) {
							for (var id in data[category]) {
								var value = data[category][id]
								var file = `${category}-${id}.json`
								tasks.push(value ? writeData(value, file) : removeData(file))
							}
						}
						await Promise.all(tasks)
					}
				}
			},
			saveCreds: () => {
				return writeData(creds, 'creds.json')
			}
		}
	}

var KEY_MAP = {
	'pre-key': 'preKeys',
	'session': 'sessions',
	'sender-key': 'senderKeys',
	'app-state-sync-key': 'appStateSyncKeys',
	'app-state-sync-version': 'appStateVersions',
	'sender-key-memory': 'senderKeyMemory'
}

var useMemoryAuthState = function useMemoryAuthState() {
	var creds = initAuthCreds()
	var keys = {}

	var saveCreds = () => undefined
	return {
		state: {
			creds,
			keys: {
				get: (type, ids) => {
					var key = KEY_MAP[type]
					return ids.reduce((dict, id) => {
						// @ts-ignore
						var value = keys[key]?.[id]
						if (value) {
							if (type === 'app-state-sync-key') {
								value = proto.AppStateSyncKeyData.fromObject(value)
							}
							dict[id] = value
						}
						return dict
					}, {})
				},
				set: (data) => {
					for (var _key in data) {
						var key = KEY_MAP[_key]
						keys[key] = keys[key] || {}
						Object.assign(keys[key], data[_key])
					}
				}
			}
		},
		saveCreds
	}
}

// ✅ storeSystem wrapper agar `import storeSystem from './store.js'`
// dan pemakaian `storeSystem.fixFileName(...)` & `storeSystem.useMultiFileAuthState(...)`
// di connection.js tetap jalan.
const storeSystem = {
	makeInMemoryStore,
	useMultiFileAuthState,
	useMemoryAuthState,
	fixFileName,
	JSONreplacer,
	KEY_MAP
}

export default storeSystem
export {
	makeInMemoryStore,
	useMultiFileAuthState,
	useMemoryAuthState,
	fixFileName,
	JSONreplacer,
	KEY_MAP
}
