// @ts-check
import {
	WAMessageStubType
} from '@whiskeysockets/baileys';
import PhoneNumber from 'awesome-phonenumber';
import chalk from 'chalk';
import {
	watchFile
} from 'fs';
import moment from 'moment-timezone';
import gradient from 'gradient-string';
import db from './database.js';
import Helper from './helper.js';

moment.locale('id');

var terminalImage = Helper.opts['img'] ? (await import('terminal-image')).default : '';
var urlRegex = (await import('url-regex-safe')).default({
	strict: false
});

// Zona waktu tampilan log — sesuaikan kalau server di region lain
var LOG_TIMEZONE = 'Asia/Jakarta';

/**
 * Warna teks. chalk v5 menghapus chalk.keyword() — versi ini cocok dengan
 * nama method bawaan chalk (red, black, dst.) sehingga jalan di chalk 4 dan 5.
 * @param {string} text
 * @param {string} [color]
 */
function color(text, color) {
	if (!color) return chalk.green(text);
	if (color.startsWith('#')) return chalk.hex(color)(text);
	var fn = chalk[color.toLowerCase()];
	return typeof fn === 'function' ? fn(text) : chalk.green(text);
}

/**
 * Warna background. Sama seperti color(): chalk.bgKeyword() sudah tidak ada
 * di chalk v5, jadi dicocokkan ke method bgRed, bgBlack, dst.
 * @param {string} text
 * @param {string} [color]
 */
function bgColor(text, color) {
	if (!color) return chalk.bgGreen(text);
	if (color.startsWith('#')) return chalk.bgHex(color)(text);
	var name = 'bg' + color[0].toUpperCase() + color.slice(1).toLowerCase();
	var fn = chalk[name];
	return typeof fn === 'function' ? fn(text) : chalk.bgGreen(text);
}

global.color = color;
global.bgColor = bgColor;

/**
 * Format nomor internasional yang tahan jid aneh (@lid, @broadcast, @newsletter).
 * awesome-phonenumber mengembalikan undefined untuk input tidak valid —
 * fallback ke jid mentah supaya tidak pernah crash.
 * @param {string} jid
 * @returns {string}
 */
function formatNumber(jid) {
	try {
		var num = PhoneNumber('+' + String(jid).replace(/@.*$/, '')).getNumber('international');
		return num || String(jid);
	} catch {
		return String(jid);
	}
}

/**
 * conn.getName yang aman — tidak crash kalau socket belum siap atau jid tidak dikenal.
 * @param {any} conn
 * @param {string} jid
 * @returns {Promise<string>}
 */
async function getName(conn, jid) {
	try {
		return await conn.getName?.(jid) || '';
	} catch {
		return '';
	}
}

export default async function(m, conn = {
	user: {}
}) {
	var _name = await getName(conn, m.sender) || m.pushName || '';
	var sender = formatNumber(m.sender) + (_name ? ' ~' + _name : '');
	var chat = await getName(conn, m.chat);

	var img;
	try {
		if (Helper.opts['img'])
			img = m.mtype && /sticker|image/gi.test(m.mtype) ? await terminalImage.buffer(await m.download()) : false;
	} catch (e) {
		console.error(e);
	}

	var msg = m.msg || {};
	var filesize = (msg.vcard ?
		msg.vcard.length :
		msg.fileLength ?
		(msg.fileLength.low || msg.fileLength) :
		// Baileys baru mengganti nama field ini dari 'axolotl...' menjadi 'senderKeyDistributionMessage'
		(msg.senderKeyDistributionMessage || msg.axolotlSenderKeyDistributionMessage) ?
		(msg.senderKeyDistributionMessage || msg.axolotlSenderKeyDistributionMessage).length :
		m.text ?
		m.text.length :
		0) || 0;

	var user = db.data.users[m.sender];
	var meJid = (conn.user?.jid || conn.user?.id || '');
	var me = meJid ? formatNumber(meJid) : '';

	var stp = m.messageStubType != null ? (WAMessageStubType[m.messageStubType] || '') : '';
	var tipe = m.mtype ? m.mtype.replace(/message$/i, '').replace('audio', msg.ptt ? 'PTT' : 'audio').replace(/^./, v => v.toUpperCase()) : '';
	var frm = filesize === 0 ? 0 : (filesize / 1009 ** Math.floor(Math.log(filesize) / Math.log(1000))).toFixed(1);
	var fr = ['', ...'KMGTP'][Math.floor(Math.log(filesize) / Math.log(1000))] || '';

	// messageTimestamp bisa number atau Long object — dinormalisasi dulu,
	// kalau tidak moment(Long * 1000) = Invalid Date di log
	var rawTs = m.messageTimestamp;
	var t = rawTs ?
		(typeof rawTs === 'object' && rawTs.low != null ? rawTs.low : Number(rawTs)) * 1000 :
		Date.now();
	var waktu = moment(t).tz(LOG_TIMEZONE).format('DD/MM/YY HH:mm:ss');

	if (!m.isCommand && !m.isGroup) {
		console.log(
			bgColor(color('[MSG]', 'black'), '#E8FF03'),
			gradient.morning(waktu),
			bgColor(color(stp, 'black'), '#84FF02'),
			bgColor(color(`[${frm} ${fr}B]`, 'black'), '#FAFFD1'),
			bgColor(color(`${tipe}`, 'black'), '#E8FF03'),
			' from',
			color(sender, '#1CFF00'));
	}
	if (!m.isCommand && m.isGroup) {
		console.log(
			bgColor(color('[MSG]', 'black'), '#E8FF03'),
			gradient.morning(waktu),
			bgColor(color(stp, 'black'), '#84FF02'),
			bgColor(color(`[${frm} ${fr}B]`, 'black'), '#FAFFD1'),
			bgColor(color(`${tipe}`, 'black'), '#E8FF03'),
			' from',
			color(sender, '#1CFF00'),
			'in',
			gradient.morning(chat ? chat : m.chat));
	}
	if (m.isCommand && !m.isGroup) {
		console.log(
			bgColor(color('[CMD]', 'black'), '#FF7800'),
			gradient.morning(waktu),
			bgColor(color(`[${frm} ${fr}B]`, 'black'), '#FAFFD1'),
			bgColor(color(`${tipe}`, 'black'), '#FF7800'),
			' from',
			color(sender, '#03E7B5'));
	}
	if (m.isCommand && m.isGroup) {
		console.log(
			bgColor(color('[CMD]', 'black'), '#FF7800'),
			gradient.morning(waktu),
			bgColor(color(`[${frm} ${fr}B]`, 'black'), '#FAFFD1'),
			bgColor(color(`${tipe}`, 'black'), '#FF7800'),
			' from',
			color(sender, '#03E7B5'),
			'in',
			gradient.morning(chat ? chat : m.chat));
	}

	if (img) console.log(img.trimEnd());

	if (typeof m.text === 'string' && m.text) {
		var log = m.text.replace(/‎+/g, '');
		var mdRegex = /(?<=(?:^|[\s\n])\S?)(?:([*_~])(.+?)\1|```((?:.||[\n\r])+?)```)(?=\S?(?:[\s\n]|$))/g;
		var mdFormat = (depth = 4) => (_, type, text, monospace) => {
			var types = {
				_: 'italic',
				'*': 'bold',
				'~': 'strikethrough'
			};
			text = text || monospace;
			var formatted = !types[type] || depth < 1 ? text : chalk[types[type]](text.replace(mdRegex, mdFormat(depth - 1)));
			return formatted;
		};
		if (log.length < 4096)
			log = log.replace(urlRegex, (url, i, text) => {
				var end = url.length + i;
				return i === 0 || end === text.length || (/^\s$/.test(text[end]) && /^\s$/.test(text[i - 1])) ? chalk.blueBright(url) : url;
			});
		log = log.replace(mdRegex, mdFormat(4));
		if (m.mentionedJid)
			for (var mentioned of m.mentionedJid)
				log = log.replace('@' + mentioned.split('@')[0], chalk.blueBright('@' + await getName(conn, mentioned)));
		console.log(m.error != null ? gradient(['#FF0104', '#FFA002'])(log) : m.isCommand ? color(log, '#FBFF00') : color(log, '#FEFFED'));
	}

	if (Array.isArray(m.messageStubParameters) && m.messageStubParameters.length) {
		var stubNames = [];
		for (var jid of m.messageStubParameters) {
			jid = conn.decodeJid ? conn.decodeJid(jid) : jid;
			var name = await getName(conn, jid);
			stubNames.push(chalk.gray(formatNumber(jid) + (name ? ' ~' + name : '')));
		}
		console.log(stubNames.join(', '));
	}

	if (m.mtype && /document/i.test(m.mtype)) console.log(`📄 ${msg.fileName || msg.displayName || 'Document'}`);
	else if (m.mtype && /ContactsArray/i.test(m.mtype)) console.log(`👨‍👩‍👧‍👦 ${' ' || ''}`);
	else if (m.mtype && /contact/i.test(m.mtype)) console.log(`👨 ${msg.displayName || ''}`);
	else if (m.mtype && /audio/i.test(m.mtype)) {
		var duration = msg.seconds || 0;
		console.log(`${msg.ptt ? '🎤 (PTT ' : '🎵 ('}AUDIO) ${Math.floor(duration / 60).toString().padStart(2, '0')}:${(duration % 60).toString().padStart(2, '0')}`);
	}

	console.log();
}

var file = Helper.__filename(import.meta.url);
watchFile(file, () => {
	console.log(chalk.redBright("Update 'lib/print.js'"));
});
