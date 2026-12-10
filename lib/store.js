// @ts-check.
import {
	readFileSync,
	writeFileSync,
	existsSync
} from 'fs'

import {
	initAuthCreds,
	BufferJSON,
	proto,
	isJidBroadcast,
	isJidGroup,
	WAMessageStubType,
	updateMessageWithReceipt,
	updateMessageWithReaction,
	useMultiFileAuthState
} from '@whiskeysockets/baileys'

var TIME_TO_DATA_STALE = 5 * 60 * 1000

function makeInMemoryStore() {
	var chats = {}
	var messages = {}
	var state = {
		connection: 'close'
	}

	function loadMessage(jid, id = null) {
		var message = null
		if (jid && !id) {
			id = jid
			var filter = (m) => m.key?.id == id
			var messageFind = Object.entries(messages)
				.find(([, msgs]) => {
					return msgs.find(filter)
				})
			message = messageFind?.[1]?.find(filter)
		} else {
			// @ts-ignore
			jid = jid?.decodeJid?.()
			if (!(jid in messages)) return null;
			message = messages[jid].find(m => m.key.id == id)
		}
		return message ? message : null
	}

	async function fetchGroupMetadata(jid, groupMetadata) {
		// @ts-ignore
		jid = jid?.decodeJid?.()
		if (!isJidGroup(jid)) return
		if (!(jid in chats)) return chats[jid] = {
			id: jid
		}
		var isRequiredToUpdate = !chats[jid].metadata || Date.now() - (chats[jid].lastfetch || 0) > TIME_TO_DATA_STALE
		if (isRequiredToUpdate) {
			var metadata = await groupMetadata?.(jid)
			// FIX: guard Object.assign — jangan crash kalau chats[jid] undefined
			if (metadata && chats[jid]) Object.assign(chats[jid], {
				subject: metadata.subject,
				lastfetch: Date.now(),
				metadata
			})
		}
		return chats[jid]?.metadata
	}

	function fetchMessageReceipts(id) {
		var msg = loadMessage(id)
		if (!msg) return null
		return msg.userReceipt
	}

	async function fetchImageUrl(jid, profilePictureUrl) {
		// @ts-ignore
		jid = jid?.decodeJid?.()
		if (!(jid in chats)) return chats[jid] = {
			id: jid
		}
		if (!chats[jid].imgUrl) {
			var url = await profilePictureUrl(jid, 'image').catch(() => './src/avatar_contact.png')
			if (url) chats[jid].imgUrl = url
		}
		return chats[jid].imgUrl
	}

	function getContact(jid) {
		// @ts-ignore
		jid = jid?.decodeJid?.()
		if (!(jid in chats)) return null
		return chats[jid]
	}

	var upsertMessage = (jid, message, type = 'append') => {
		// @ts-ignore
		jid = jid?.decodeJid?.()
		if (!(jid in messages)) messages[jid] = []

		delete message.message?.messageContextInfo
		delete message.message?.senderKeyDistributionMessage

		var msg = loadMessage(jid, message.key.id)
		if (msg) {
			Object.assign(msg, message)
		} else {
			if (type == 'append') messages[jid].push(message)
			else messages[jid].splice(0, 0, message)
		}
	}

	function bind(ev, opts = {
		groupMetadata: () => null
	}) {
		ev.on('connection.update', update => {
			Object.assign(state, update)
		})

		ev.on('chats.set', function store(chatsSet) {
			for (var chat of chatsSet.chats) {
				// @ts-ignore
				var id = chat.id?.decodeJid?.()
				if (!id) continue
				// FIX: guard Object.assign
				if (!(id in chats)) chats[id] = {
					...chat,
					isChats: true,
					...(chat.name ? {
						name: /** @type {String} */ (chat.name)
					} : {})
				}
				if (chat.name) chats[id].name = chat.name
			}
		})

		ev.on('contacts.set', function store(contactsSet) {
			for (var contact of contactsSet.contacts) {
				// @ts-ignore
				var id = contact.id?.decodeJid?.()
				if (!id) continue
				// FIX: guard Object.assign
				chats[id] = Object.assign(chats[id] || {}, {
					...contact,
					isContact: true
				})
			}
		})

		ev.on('messages.set', function store(messagesSet) {
			for (var message of messagesSet.messages) {
				// @ts-ignore
				var jid = message.key.remoteJid?.decodeJid?.()
				if (!jid) continue
				if (isJidBroadcast(jid)) continue
				if (!(jid in messages)) messages[jid] = []
				var id = message.key.id
				var msg = loadMessage(jid, id)
				upsertMessage(jid, proto.WebMessageInfo.fromObject(message), 'prepend')
			}
		})

		ev.on('contacts.update', function store(contactsUpdate) {
			for (var contact of contactsUpdate) {
				// @ts-ignore
				var id = contact.id?.decodeJid?.()
				if (!id) continue
				// FIX: guard Object.assign
				chats[id] = Object.assign(chats[id] || {}, {
					id,
					...contact,
					isContact: true
				})
			}
		})

		ev.on('chats.upsert', async function store(chatsUpsert) {
			await Promise.all(chatsUpsert.map(async (chat) => {
				// @ts-ignore
				var id = chat.id?.decodeJid?.()
				if (!id || isJidBroadcast(id)) return
				// @ts-ignore
				if (!(id in chats)) chats[id] = {
					id,
					...chat,
					isChats: true
				}
				var isGroup = isJidGroup(id)
				// FIX: guard Object.assign
				if (chats[id]) Object.assign(chats[id], {
					...chat,
					isChats: true
				})
				if (isGroup && !chats[id].metadata) Object.assign(chats[id], {
					metadata: await fetchGroupMetadata(id, opts.groupMetadata)
				})
			}))
		})

		ev.on('chats.update', function store(chatsUpdate) {
			for (var chat of chatsUpdate) {
				// @ts-ignore
				var id = chat.id?.decodeJid?.()
				if (!id) continue
				// @ts-ignore
				if (!(id in chats)) chats[id] = {
					id,
					...chat,
					isChats: true
				}
				if (chat.unreadCount) chat.unreadCount += chats[id].unreadCount || 0
				// FIX: guard Object.assign
				if (chats[id]) Object.assign(chats[id], {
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
			// FIX: guard Object.assign
			if (chats[id]) Object.assign(chats[id], presenceUpdate)
		})

		ev.on('messages.upsert', function store(messagesUpsert) {
			var {
				messages: newMessages,
				type
			} = messagesUpsert
			switch (type) {
				case 'append':
				case 'notify':
					for (var msg of newMessages) {
						// @ts-ignore
						var jid = msg.key.remoteJid?.decodeJid?.()
						if (!jid || isJidBroadcast(jid)) continue

						if (msg.messageStubType == WAMessageStubType.CIPHERTEXT) continue
						if (!(jid in messages)) messages[jid] = []
						var message = loadMessage(jid, msg.key.id)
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
			for (var message of messagesUpdate) {
				// @ts-ignore
				var jid = message.key.remoteJid?.decodeJid?.()
				if (!jid) continue
				var id = message.key.id
				if (isJidBroadcast(jid)) continue
				if (!(jid in messages)) messages[jid] = []
				var msg = loadMessage(jid, id)
				if (!msg) return
				if (message.update.messageStubType == WAMessageStubType.REVOKE) {
					continue
				}
				// @ts-ignore
				var msgIndex = messages[jid].findIndex(m => m.key.id === id)
				// FIX: guard — msgIndex bisa -1
				if (msgIndex >= 0 && messages[jid][msgIndex]) Object.assign(messages[jid][msgIndex], message.update)
			}
		})

		ev.on('groups.update', async function store(groupsUpdate) {
			await Promise.all(groupsUpdate.map(async (group) => {
				// @ts-ignore
				var id = group.id?.decodeJid?.()
				if (!id) return
				var isGroup = isJidGroup(id)
				if (!isGroup) return
				if (!(id in chats)) chats[id] = {
					id,
					...group,
					isChats: true
				}
				if (!chats[id].metadata) Object.assign(chats[id], {
					metadata: await fetchGroupMetadata(id, opts.groupMetadata)
				})
				// FIX: guard — metadata bisa undefined
				if (chats[id].metadata) Object.assign(chats[id].metadata, group)
			}))
		})

		ev.on('group-participants.update', async function store(groupParticipantsUpdate) {
			// @ts-ignore
			var id = groupParticipantsUpdate.id?.decodeJid?.()
			if (!id || !isJidGroup(id)) return
			if (!(id in chats) || !chats[id].metadata) Object.assign(chats[id], {
				metadata: await fetchGroupMetadata(id, opts.groupMetadata)
			})
			var metadata = chats[id]?.metadata
			if (!metadata) return console.log(`Try to update group ${id} but metadata not found in 'group-participants.update'`)
			metadata.participants = metadata.participants || []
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

			Object.assign(chats[id], {
				metadata
			})
		})

		ev.on('message-receipt.update', function store(messageReceiptUpdate) {
			for (var {
					key,
					receipt
				} of messageReceiptUpdate) {
				// @ts-ignore
				var jid = key.remoteJid?.decodeJid?.()
				if (!jid) continue
				var id = key.id
				if (!(jid in messages)) messages[jid] = []
				var msg = loadMessage(jid, id)
				if (!msg) return
				updateMessageWithReceipt(msg, receipt)
			}
		})

		ev.on('messages.reaction', function store(reactions) {
			for (var {
					key,
					reaction
				} of reactions) {
				// @ts-ignore
				var jid = key.remoteJid?.decodeJid?.()
				if (!jid) continue
				var msg = loadMessage(jid, key.id)
				if (!msg) return
				updateMessageWithReaction(msg, reaction)
			}
		})

	}

	function toJSON() {
		return {
			chats,
			messages
		}
	}

	function fromJSON(json) {
		Object.assign(chats, json.chats)
		for (var jid in json.messages)
			messages[jid] = json.messages[jid].map(m => m && proto.WebMessageInfo.fromObject(m)).filter(m => m && m.messageStubType != WAMessageStubType.CIPHERTEXT)

	}

	/** @param {string} path  */
	function writeToFile(path) {
		writeFileSync(path, JSON.stringify(toJSON(), (key, value) => key == 'isChats' ? undefined : value, 2))
	}

	/** @param {string} path  */
	function readFromFile(path) {
		if (existsSync(path)) {
			var result = JSON.parse(readFileSync(path, {
				encoding: 'utf-8'
			}))
			fromJSON(result)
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
	if (value == null) return
	var baileysJSON = BufferJSON.replacer(key, value)
	return baileysJSON
}

var fixFileName = (file) => file?.replace(/\//g, '__')?.replace(/:/g, '-')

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
					return ids.reduce(
						(dict, id) => {
							// @ts-ignore
							var value = keys[key]?.[id]
							if (value) {
								if (type === 'app-state-sync-key') {
									value = proto.AppStateSyncKeyData.fromObject(value)
								}

								dict[id] = value
							}

							return dict
						}, {}
					)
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
		// @ts-ignore
		saveCreds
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
