import {
	WAMessageStubType
} from '@whiskeysockets/baileys'
import PhoneNumber from 'awesome-phonenumber'
import chalk from 'chalk'
import {
	watchFile
} from 'fs'
import { fileURLToPath } from 'url'
import db from './database.js'
import moment from 'moment-timezone'
import gradient from 'gradient-string'
import Helper from './helper.js'

// ✅ OK: WAMessageStubType masih tersedia sebagai named export di Baileys 7.x
// ✅ Fix: global.opts belum tentu ada; pakai Helper.opts sebagai fallback
const opts = global.opts || Helper.opts || {}

var terminalImage = opts['img'] ? (await import('terminal-image')).default : ''
var urlRegex = (await import('url-regex-safe')).default({
	strict: false
})
moment.tz('Asia/Jakarta').locale('id')

var color = (text, color) => {
	return !color ? chalk.green(text) : color.startsWith('#') ? chalk.hex(color)(text) : chalk.keyword(color)(text)
}

function bgColor(text, color) {
	return !color ?
		chalk.bgGreen(text) :
		color.startsWith('#') ?
			chalk.bgHex(color)(text) :
			chalk.bgKeyword(color)(text)
}

global.color = color
global.bgColor = bgColor

/** @param {any} v */
function safeNumber(v, fallback = 0) {
	if (v === null || v === undefined) return fallback
	var n = Number(v)
	return Number.isFinite(n) ? n : fallback
}

export default async function (m, conn = { user: {} }) {
	if (!m) return

	// ✅ Guard: m.sender bisa undefined
	var senderJid = typeof m.sender === 'string' ? m.sender : ''
	var senderNumber = senderJid ? PhoneNumber('+' + senderJid.replace('@s.whatsapp.net', '')).getNumber('international') : senderJid

	var _name = ''
	try {
		_name = await Promise.resolve(conn.getName?.(senderJid)).catch(() => '')
	} catch {
		_name = ''
	}
	if (!_name) _name = m.pushName || ''

	var sender = senderNumber + (_name ? ' ~' + _name : '')

	var chat = m.chat || ''
	try {
		chat = await Promise.resolve(conn.getName?.(chat)).catch(() => chat)
	} catch {
		chat = m.chat || ''
	}

	var img
	try {
		if (opts['img'] && /sticker|image/gi.test(m.mtype || '')) {
			img = await terminalImage.buffer(await m.download())
		}
	} catch (e) {
		console.error(e)
	}

	var filesize = (m.msg ?
		m.msg.vcard ?
			m.msg.vcard.length :
			m.msg.fileLength ?
				(m.msg.fileLength.low || m.msg.fileLength) :
				m.msg.axolotlSenderKeyDistributionMessage ?
					m.msg.axolotlSenderKeyDistributionMessage.length :
					m.text ?
						m.text.length :
						0 :
		m.text ? m.text.length : 0) || 0

	var me = conn.user?.jid || conn.user?.id || ''
	me = me ? PhoneNumber('+' + me.replace('@s.whatsapp.net', '')).getNumber('international') : ''

	var stp = m.messageStubType ? WAMessageStubType[m.messageStubType] : ''
	var tipe = m.mtype ? m.mtype.replace(/message$/i, '').replace('audio', (m.msg?.ptt ? 'PTT' : 'audio')).replace(/^./, v => v.toUpperCase()) : ''
	var frm = filesize === 0 ? 0 : (filesize / 1009 ** Math.floor(Math.log(filesize) / Math.log(1000))).toFixed(1)
	var fr = ['', ...'KMGTP'][Math.floor(Math.log(filesize) / Math.log(1000))] || ''
	var t = safeNumber(m.messageTimestamp, Date.now() / 1000)

	if (!m.isCommand && !m.isGroup) {
		console.log(
			bgColor(color(`[MSG]`, 'black'), '#E8FF03'),
			gradient.morning(moment(t * 1000).format('DD/MM/YY HH:mm:ss')),
			bgColor(color(stp, 'black'), '#84FF02'),
			bgColor(color(`[${frm} ${fr}B]`, 'black'), '#FAFFD1'),
			bgColor(color(`${tipe}`, 'black'), '#E8FF03'),
			` from`,
			color(sender, '#1CFF00'))
	}
	if (!m.isCommand && m.isGroup) {
		console.log(
			bgColor(color(`[MSG]`, 'black'), '#E8FF03'),
			gradient.morning(moment(t * 1000).format('DD/MM/YY HH:mm:ss')),
			bgColor(color(stp, 'black'), '#84FF02'),
			bgColor(color(`[${frm} ${fr}B]`, 'black'), '#FAFFD1'),
			bgColor(color(`${tipe}`, 'black'), '#E8FF03'),
			` from`,
			color(sender, '#1CFF00'),
			'in',
			gradient.morning(chat || m.chat || ''))
	}
	if (m.isCommand && !m.isGroup) {
		console.log(
			bgColor(color(`[CMD]`, 'black'), '#FF7800'),
			gradient.morning(moment(t * 1000).format('DD/MM/YY HH:mm:ss')),
			bgColor(color(`[${frm} ${fr}B]`, 'black'), '#FAFFD1'),
			bgColor(color(`${tipe}`, 'black'), '#FF7800'),
			` from`,
			color(sender, '#03E7B5'))
	}
	if (m.isCommand && m.isGroup) {
		console.log(
			bgColor(color(`[CMD]`, 'black'), '#FF7800'),
			gradient.morning(moment(t * 1000).format('DD/MM/YY HH:mm:ss')),
			bgColor(color(`[${frm} ${fr}B]`, 'black'), '#FAFFD1'),
			bgColor(color(`${tipe}`, 'black'), '#FF7800'),
			` from`,
			color(sender, '#03E7B5'),
			'in',
			gradient.morning(chat || m.chat || ''))
	}

	if (img) console.log(img.trimEnd())

	if (typeof m.text === 'string' && m.text) {
		var log = m.text.replace(/\u200e+/g, '')
		var mdRegex = /(?<=(?:^|[\s\n])\S?)(?:([*_~])(.+?)\1|```((?:.||[\n\r])+?)```)(?=\S?(?:[\s\n]|$))/g
		var mdFormat = (depth = 4) => (_, type, text, monospace) => {
			var types = {
				_: 'italic',
				'*': 'bold',
				'~': 'strikethrough'
			}
			text = text || monospace
			var formatted = !types[type] || depth < 1 ? text : chalk[types[type]](text.replace(mdRegex, mdFormat(depth - 1)))
			return formatted
		}
		if (log.length < 4096)
			log = log.replace(urlRegex, (url, i, text) => {
				var end = url.length + i
				return i === 0 || end === text.length || (/^\s$/.test(text[end]) && /^\s$/.test(text[i - 1])) ? chalk.blueBright(url) : url
			})
		log = log.replace(mdRegex, mdFormat(4))
		if (Array.isArray(m.mentionedJid)) {
			for (var user of m.mentionedJid) {
				var uname = ''
				try {
					uname = await Promise.resolve(conn.getName?.(user)).catch(() => '')
				} catch {
					uname = ''
				}
				log = log.replace('@' + user.split`@`[0], chalk.blueBright('@' + (uname || user.split`@`[0])))
			}
		}
		console.log(m.error != null ? gradient(['#FF0104', '#FFA002'])(log) : m.isCommand ? color(log, '#FBFF00') : color(log, '#FEFFED'))
	}

	if (Array.isArray(m.messageStubParameters) && m.messageStubParameters.length) {
		var parts = []
		for (var jid of m.messageStubParameters) {
			jid = conn.decodeJid ? conn.decodeJid(jid) : jid
			var name = ''
			try {
				name = await Promise.resolve(conn.getName?.(jid)).catch(() => '')
			} catch {
				name = ''
			}
			var num = jid ? PhoneNumber('+' + jid.replace('@s.whatsapp.net', '')).getNumber('international') : jid
			parts.push(chalk.gray(num + (name ? ' ~' + name : '')))
		}
		console.log(parts.join(', '))
	}

	if (/document/i.test(m.mtype || '')) console.log(`📄 ${m.msg?.fileName || m.msg?.displayName || 'Document'}`)
	else if (/ContactsArray/i.test(m.mtype || '')) console.log(`👨‍👩‍👧‍👦 ${' ' || ''}`)
	else if (/contact/i.test(m.mtype || '')) console.log(`👨 ${m.msg?.displayName || ''}`)
	else if (/audio/i.test(m.mtype || '')) {
		var duration = safeNumber(m.msg?.seconds, 0)
		console.log(`${m.msg?.ptt ? '🎤 (PTT ' : '🎵 ('}AUDIO) ${Math.floor(duration / 60).toString().padStart(2, 0)}:${(duration % 60).toString().padStart(2, 0)}`)
	}

	console.log()
}

var file = fileURLToPath(import.meta.url)
watchFile(file, () => {
	console.log(chalk.redBright("Update 'lib/print.js'"))
})
