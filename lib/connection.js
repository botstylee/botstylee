// @ts-check
import path from 'path'
import storeSystem, { makeInMemoryStore } from './store.js'
import Helper from './helper.js'
import { HelperConnection } from './simple.js'
import importFile from './import.js'
import db, { loadDatabase } from './database.js'
import single2multi from './single2multi.js'
import P from 'pino'
import pretty from 'pino-pretty'
import inquery from 'inquirer'
import QRCode from 'qrcode'

// ✅ FIX: makeWASocket adalah named export di Baileys 7.x
// ✅ FIX: isPnUser & isLidUser tersedia sebagai helper, bukan isJidUser
import {
	makeWASocket,
	DisconnectReason,
	fetchLatestBaileysVersion as versi,
	isPnUser,
	isLidUser
} from '@whiskeysockets/baileys'

var stream = pretty({ colorize: true })

var authFolder = storeSystem.fixFileName(`${Helper.opts._[0] || ''}sessions`)
var authFile = `${Helper.opts._[0] || 'session'}.data.json`

var [isCredsExist, isAuthSingleFileExist] = await Promise.all([
	Helper.checkFileExists(authFolder + '/creds.json'),
	Helper.checkFileExists(authFile)
])

// ✅ FIX: Baileys 7.x mewajibkan folder auth berisi lid-mapping, device-list, tctoken
// useMultiFileAuthState sudah menangani ini otomatis, tapi pastikan folder lama dihapus
var authState = await storeSystem.useMultiFileAuthState(authFolder)

// Cache pesan manual karena makeInMemoryStore sudah tidak ada
var msgCache = new Map()

// ✅ FIX: Pastikan global.store selalu tersedia sebelum HelperConnection dipakai
if (!global.store) {
	global.store = makeInMemoryStore()
}

// Convert single auth to multi auth
if (Helper.opts['singleauth'] || Helper.opts['singleauthstate']) {
	if (!isCredsExist && isAuthSingleFileExist) {
		console.debug('- singleauth -', 'creds.json not found', 'compiling singleauth to multiauth...')
		await single2multi(authFile, authFolder, authState)
		console.debug('- singleauth -', 'compiled successfully')
		authState = await storeSystem.useMultiFileAuthState(authFolder)
	} else if (!isAuthSingleFileExist) {
		console.error('- singleauth -', 'singleauth file not found')
	}
}

var storeFile = `${Helper.opts._[0] || 'data'}.store.json`

var logger = P({
	timestamp: () => `,"time":"${new Date().toJSON()}"`,
	level: Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone'] ? 'silent' : 'info'
}, stream).child({
	class: 'baileys'
})

/** @type {import('@whiskeysockets/baileys').UserFacingSocketConfig} */
var connectionOptions = {
	auth: authState.state,
	logger
}

/**
 * @typedef {{
 *  handler?: typeof import('../handler').handler;
 *  participantsUpdate?: typeof import('../handler').participantsUpdate;
 *  groupsUpdate?: typeof import('../handler').groupsUpdate;
 *  onDelete?: typeof import('../handler').deleteUpdate;
 *  connectionUpdate?: typeof connectionUpdate;
 *  credsUpdate?: () => void
 * }} EventHandlers
 * @typedef {Required<import('@whiskeysockets/baileys').UserFacingSocketConfig>['logger']} Logger
 * @typedef {ReturnType<typeof makeWASocket> & EventHandlers & {
 *  isInit?: boolean;
 *  isReloadInit?: boolean;
 *  msgqueque?: import('./queque').default;
 *  logger?: Logger
 * }} Socket
 */

var askForNumber = {
	type: 'input',
	name: 'number',
	message: 'Please enter your mobile phone number: ',
	validate: value => {
		let regex = /^[-+\d\s]+$/
		let pass = regex.test(value)
		if (pass) return true
		return 'Please enter a valid phone number...\nexample: +62 811-1111-1111 or 6281111111111'
	}
}

/** @type {Map<string, Socket>} */
var conns = new Map()

// Flag agar QR hanya ditampilkan sekali
var qrDisplayed = false

/**
 * @param {Socket?} oldSocket
 * @param {{
 *  handler?: typeof import('../handler');
 *  isChild?: boolean;
 *  connectionOptions?: Partial<import('@whiskeysockets/baileys').UserFacingSocketConfig>;
 * }} opts
 */
async function start(oldSocket = null, opts = {}) {
	// Cek versi Baileys terbaru
	var { version } = await versi()

	/** @type {Socket} */
	var conn = makeWASocket({
		...connectionOptions,
		...opts.connectionOptions,
		// ✅ FIX: Mitigasi CVE-2026-48063: Matikan history sync otomatis
		shouldSyncHistoryMessage: () => false,
		// getMessage pakai cache
		getMessage: async (key) => {
			return msgCache.get(key.id) || undefined
		},
		// Format browser yang lebih aman
		browser: ['BOTSTYLEE', 'safari', '4.0.0'],
		version,
		patchMessageBeforeSending: (message) => {
			var requiresPatch = !!(
				message.buttonsMessage ||
				message.templateMessage ||
				message.listMessage
			)
			if (requiresPatch) {
				message = {
					viewOnceMessage: {
						message: {
							messageContextInfo: {
								deviceListMetadataVersion: 2,
								deviceListMetadata: {}
							},
							...message
						}
					}
				}
			}
			return message
		}
	})

	console.clear()

	// Pairing code (precedence diperbaiki)
	if ((Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone']) && !conn.authState.creds.me) {
		var inq = await inquery.prompt(askForNumber)
		console.log('use this code in your whatsapp: ' + await conn.requestPairingCode(inq.number.replace(/[^0-9]/g, '')))
	}

	// ✅ FIX: Kirim store ke HelperConnection (global.store sudah dipastikan ada)
	HelperConnection(conn, {
		logger,
		store: global.store
	})

	// ✅ FIX: Bind store ke event socket yang aktif
	if (global.store && typeof global.store.bind === 'function') {
		global.store.bind(conn.ev, {
			groupMetadata: (jid) => conn.groupMetadata(jid)
		})
	}

	if (oldSocket) {
		conn.isInit = oldSocket.isInit
		conn.isReloadInit = oldSocket.isReloadInit
	}
	if (conn.isInit == null) {
		conn.isInit = false
		conn.isReloadInit = true
	}

	// Simpan pesan terbaru untuk fitur reply/quote
	conn.ev.on('messages.upsert', ({ messages }) => {
		for (const m of messages) {
			if (m.key?.id) msgCache.set(m.key.id, m)
		}
	})

	await reload(conn, false, opts).then((success) => console.log('- bind handler event -', success))

	// ✅ FIX: Daftarkan koneksi default agar conns konsisten
	if (!conns.has('default')) conns.set('default', conn)

	return conn
}

var OldHandler = null

/**
 * @param {Socket} conn
 * @param {boolean} restartConnection
 * @param {{
 *  handler?: Promise<typeof import('../handler')> | typeof import('../handler');
 *  isChild?: boolean
 * }} opts
 */
async function reload(conn, restartConnection, opts = {}) {
	if (!opts.handler) opts.handler = importFile(Helper.__filename(path.resolve('./handler.js'))).catch(console.error)
	if (opts.handler instanceof Promise) opts.handler = await opts.handler
	if (!opts.handler && OldHandler) opts.handler = OldHandler
	OldHandler = opts.handler

	var isReloadInit = !!conn.isReloadInit

	if (restartConnection) {
		try {
			conn.ws.close()
		} catch {}
		conn.ev.removeAllListeners()
		// Kembalikan socket baru, jangan Object.assign
		var newConn = await start(conn, opts)
		return newConn
	}

	Object.assign(conn, getMessageConfig())

	if (!isReloadInit) {
		if (conn.handler) conn.ev.off('messages.upsert', conn.handler)
		if (conn.connectionUpdate) conn.ev.off('connection.update', conn.connectionUpdate)
		if (conn.credsUpdate) conn.ev.off('creds.update', conn.credsUpdate)
		if (conn.participantsUpdate) conn.ev.off('group-participants.update', conn.participantsUpdate)
	}
	if (opts.handler) {
		conn.handler = /** @type {typeof import('../handler')} */ (opts.handler).handler.bind(conn)
		conn.participantsUpdate = /** @type {typeof import('../handler')} */ (opts.handler).participantsUpdate.bind(conn)
	}
	if (!opts.isChild) conn.connectionUpdate = connectionUpdate.bind(conn)
	conn.credsUpdate = authState.saveCreds.bind(conn)

	/** @typedef {Required<EventHandlers>} Event */
	conn.ev.on('messages.upsert', /** @type {Event} */ (conn).handler)
	if (!opts.isChild) conn.ev.on('connection.update', /** @type {Event} */ (conn).connectionUpdate)
	conn.ev.on('creds.update', /** @type {Event} */ (conn).credsUpdate)
	conn.ev.on('group-participants.update', /** @type {Event} */ (conn).participantsUpdate)

	conn.isReloadInit = false
	return true
}

// === RENDER QR ===
async function renderQR(text) {
	// ✅ FIX: Opsi diatur agar QR kecil, rapi, dan bisa dipindai di terminal
	// small: true → pakai setengah blok (▀/▄), QR lebih pendek secara vertikal
	// scale: 1   → 1 karakter per modul, ukuran minimal
	// margin: 1  → quiet zone minimal, cukup untuk scanner
	const opts = {
		type: 'terminal',
		small: true,
		scale: 1,
		margin: 1,
		errorCorrectionLevel: 'L'
	}

	try {
		// ✅ Pakai versi promise agar urutan output rapi
		const str = await QRCode.toString(text, opts)
		const lines = str.split('\n').filter(line => line.trim() !== '')
		console.log(lines.join('\n'))
	} catch (err) {
		console.log('[QR] Gagal render:', err.message)
		console.log('[QR] String QR:', text)
	}
}

/**
 * @this {Socket}
 * @param {import('@whiskeysockets/baileys').BaileysEventMap<unknown>['connection.update']} update
 */
async function connectionUpdate(update) {
	var { connection, lastDisconnect, isNewLogin, qr } = update

	// Handler QR Code
	if (qr) {
		if (!qrDisplayed) {
			console.log('\n========================================')
			console.log('SCAN QR CODE INI (Hanya muncul sekali):')
			console.log('========================================\n')
			await renderQR(qr)
			console.log('\n========================================')
			console.log('QR Code tidak akan berubah. Silakan screenshot sekarang.')
			console.log('Setelah di-scan, bot akan otomatis reconnect.')
			console.log('========================================\n')
			qrDisplayed = true
		} else {
			console.log('[QR] QR Code refresh diabaikan. Gunakan QR yang sudah di-screenshot.')
		}
	}

	if (isNewLogin) this.isInit = true

	// ✅ FIX: Baileys 7.x tetap menggunakan statusCode, tapi kadang payload berisi kode
	var code = lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.output?.payload?.statusCode
	if (code && code !== DisconnectReason.loggedOut) {
		try {
			var newConn = await reload(this, true)
			if (newConn) {
				global.conn = newConn
				conns.set('default', newConn)
			}
		} catch (e) {
			console.error(e)
		}
		global.timestamp = global.timestamp || {}
		global.timestamp.connect = new Date()
	}

	if (connection == 'open') {
		console.log('- opened connection -')
		qrDisplayed = false
		// ✅ FIX: Daftarkan koneksi yang sudah open
		conns.set('default', this)
		global.conn = this

		// ✅ FIX: Tampilkan info LID/Pn user saat koneksi terbuka
		try {
			var me = this.user
			if (me?.id) {
				var isLid = isLidUser(me.id)
				var isPn = isPnUser(me.id)
				console.log(`- connected as ${me.name || 'unknown'} (${me.id}) -`)
				console.log(`  └─ type: ${isLid ? 'LID' : isPn ? 'Pn' : 'unknown'}`)
			}
		} catch (e) {
			// abaikan error info, jangan sampai menggagalkan koneksi
		}
	}

	if (db.data == null) loadDatabase()
}

function getMessageConfig() {
	var welcome = 'Hai, @user!\nSelamat datang di grup @subject\n\n@desc'
	var bye = 'Selamat tinggal @user!'
	var spromote = '@user sekarang admin!'
	var sdemote = '@user sekarang bukan admin!'
	var sDesc = 'Deskripsi telah diubah ke \n@desc'
	var sSubject = 'Judul grup telah diubah ke \n@subject'
	var sIcon = 'Icon grup telah diubah!'
	var sRevoke = 'Link group telah diubah ke \n@revoke'

	return { welcome, bye, spromote, sdemote, sDesc, sSubject, sIcon, sRevoke }
}

var conn = start(null, {}).catch(console.error)

export default {
	start,
	reload,

	conn,
	conns,
	logger,
	connectionOptions,

	authFolder,
	storeFile,
	authState,

	getMessageConfig
}
