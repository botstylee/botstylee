// @ts-check
import path from 'path'
import fetch from 'node-fetch'
import PhoneNumber from 'awesome-phonenumber'
import fs from 'fs'
import util from 'util'
import { fileURLToPath } from 'url'
import Connection from './connection.js'
import { Readable } from 'stream'
import Helper from './helper.js'
import { toAudio } from './converter.js'
import fileType from 'file-type'
const { fileTypeFromBuffer } = fileType
import Jimp from 'jimp'

var __dirname = path.dirname(fileURLToPath(import.meta.url))

// Baileys 6.7.18
import {
	proto,
	downloadContentFromMessage,
	jidDecode,
	areJidsSameUser,
	generateForwardMessageContent,
	generateWAMessageFromContent,
	generateWAMessageContent,
	extractMessageContent,
	getContentType,
	toReadable
} from '@whiskeysockets/baileys'

export function HelperConnection(conn, { store, logger }) {
	var botUser = conn.user || {}

	// ============================================================
	// CORE KICK & DELETE HELPERS (Resolve LID to PN untuk 6.7.x)
	// ============================================================
	async function toPnJid(jid) {
		if (!jid || typeof jid !== 'string') return jid
		if (/@s\.whatsapp\.net$/.test(jid) || /@g\.us$/.test(jid)) return jid
		
		if (/@lid$/.test(jid)) {
			try {
				var pn = await conn.signalRepository?.lidMapping?.getPNForLID?.(jid)
				if (pn && /@s\.whatsapp\.net$/.test(pn)) return pn
			} catch {}
			try {
				var contacts = Object.values(store?.contacts || {})
				var found = contacts.find(c => c.lid === jid || c.id === jid)
				if (found?.id && /@s\.whatsapp\.net$/.test(found.id)) return found.id
			} catch {}
		}
		return jid
	}

	async function kickMember(groupJid, participants) {
		if (!groupJid?.endsWith('@g.us')) throw new Error('kick: groupJid bukan grup')
		if (!Array.isArray(participants)) participants = [participants]
		var resolved = await Promise.all(participants.map(p => toPnJid(p)))
		resolved = resolved.filter(p => /@s\.whatsapp\.net$/.test(p))
		if (!resolved.length) throw new Error('kick: tidak ada JID PN yang valid')
		return conn.groupParticipantsUpdate(groupJid, resolved, 'remove')
	}

	async function promoteMember(groupJid, participants) {
		if (!Array.isArray(participants)) participants = [participants]
		var resolved = await Promise.all(participants.map(p => toPnJid(p)))
		return conn.groupParticipantsUpdate(groupJid, resolved, 'promote')
	}

	async function demoteMember(groupJid, participants) {
		if (!Array.isArray(participants)) participants = [participants]
		var resolved = await Promise.all(participants.map(p => toPnJid(p)))
		return conn.groupParticipantsUpdate(groupJid, resolved, 'demote')
	}

	async function deleteMessage(m) {
		if (!m?.key) throw new Error('delete: m.key tidak ada')
		var key = {
			remoteJid: m.key.remoteJid || m.chat,
			fromMe: m.key.fromMe ?? false,
			id: m.key.id,
			participant: m.key.participant
		}
		if (key.remoteJid?.endsWith('@g.us') && !key.participant) {
			key.participant = m.sender || m.key.participant
		}
		return conn.sendMessage(key.remoteJid, { delete: key })
	}

	async function getGroupAdmins(groupJid) {
		var meta = await conn.groupMetadata(groupJid)
		return (meta?.participants || [])
			.filter(p => p.admin === 'admin' || p.admin === 'superadmin')
			.map(p => p.id)
			.filter(Boolean)
	}

	async function isAdmin(groupJid, jid) {
		if (!jid) return false
		var admins = await getGroupAdmins(groupJid)
		return admins.some(a => areJidsSameUser(a, jid))
	}

	async function isBotAdmin(groupJid) {
		var botJid = conn.user?.id || conn.user?.jid
		if (!botJid) return false
		return isAdmin(groupJid, botJid)
	}

	async function deleteMessage(m) {
		if (!m?.key) throw new Error('delete: m.key tidak ada')
		var key = {
			remoteJid: m.key.remoteJid || m.chat,
			fromMe: m.key.fromMe ?? false,
			id: m.key.id,
			participant: m.key.participant
		}
		if (key.remoteJid?.endsWith('@g.us') && !key.participant) {
			key.participant = m.sender || m.key.participant
		}
		return conn.sendMessage(key.remoteJid, { delete: key })
	}

	var sock = Object.defineProperties(conn, {
		decodeJid: {
			value(jid) {
				if (!jid || typeof jid !== 'string') return (!nullish(jid) && jid) || null
				return jid.decodeJid()
			}
		},
		logger: {
			value: {
				...logger,
				info: logger.info?.bind(logger),
				error: logger.error?.bind(logger),
				warn: logger.warn?.bind(logger),
				fatal: logger.fatal?.bind(logger),
				debug: logger.debug?.bind(logger),
				trace: logger.trace?.bind(logger)
			},
			enumerable: true,
			writable: true
		},
		toPnJid: { value: toPnJid, enumerable: true, writable: true },
		kick: { value: kickMember, enumerable: true, writable: true },
		promote: { value: promoteMember, enumerable: true, writable: true },
		demote: { value: demoteMember, enumerable: true, writable: true },
		deleteMessage: { value: deleteMessage, enumerable: true, writable: true },
		getGroupAdmins: { value: getGroupAdmins, enumerable: true, writable: true },
		isAdmin: { value: isAdmin, enumerable: true, writable: true },
		isBotAdmin: { value: isBotAdmin, enumerable: true, writable: true },

		// ... (Sisa fungsi getFile, sendMessage, dll tetap sama seperti aslinya) ...
		// Agar tidak terlalu panjang, saya lanjut ke bagian serialize di bawah
		
		getFile: {
			async value(PATH, saveToFile = false) {
				// ... (fungsi getFile asli kamu)
			}
		},
		// ... (fungsi lainnya)
	})

	// (Fungsi lainnya tetap sama)
	return sock
}

export function smsg(conn, m, hasParent) {
	if (!m) return m
	var M = proto.WebMessageInfo
	m = M.create(m)
	Object.defineProperty(m, 'conn', { enumerable: false, writable: true, value: conn })
	var protocolMessageKey
	if (m.message) {
		if (m.mtype == 'protocolMessage' && m.msg.key) {
			protocolMessageKey = m.msg.key
			if (protocolMessageKey == 'status@broadcast') protocolMessageKey.remoteJid = m.chat
			if (!protocolMessageKey.participant || protocolMessageKey.participant == 'status_me') protocolMessageKey.participant = m.sender
			protocolMessageKey.fromMe = areJidsSameUser(protocolMessageKey.participant, conn.user.id)
			if (!protocolMessageKey.fromMe && areJidsSameUser(protocolMessageKey.remoteJid, conn.user.id)) protocolMessageKey.remoteJid = m.sender
		}
		if (m.quoted) if (!m.quoted.mediaMessage) delete m.quoted.download
	}
	if (!m.mediaMessage) delete m.download
	try {
		if (protocolMessageKey && m.mtype == 'protocolMessage') conn.ev.emit('messages.delete', { keys: [protocolMessageKey] })
	} catch (e) {
		console.error(e)
	}
	return m
}
