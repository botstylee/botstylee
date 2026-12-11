// @ts-check
import path from 'path'
import P from 'pino'
import pretty from 'pino-pretty'
import inquery from 'inquirer'
import qrcode from 'qrcode-terminal'

// Menggunakan @whiskeysockets/baileys
import makeWASocket, {
	DisconnectReason,
	makeCacheableSignalKeyStore,
	useMultiFileAuthState,
	fetchLatestBaileysVersion, // FIX 1: ambil versi WA terbaru yang diterima server
	Browsers
} from '@whiskeysockets/baileys'

import storeSystem from './store.js'
import Helper from './helper.js'
import { HelperConnection } from './simple.js'
import importFile from './import.js'
import db, { loadDatabase } from './database.js'
import single2multi from './single2multi.js'

var stream = pretty({ colorize: true })

var authFolder = storeSystem.fixFileName(`${Helper.opts._[0] || ''}sessions`)
var authFile = `${Helper.opts._[0] || 'session'}.data.json`

var [isCredsExist, isAuthSingleFileExist, authState] = await Promise.all([
	Helper.checkFileExists(authFolder + '/creds.json'),
	Helper.checkFileExists(authFile),
	useMultiFileAuthState(authFolder)
])

var store = storeSystem.makeInMemoryStore()

// Convert single auth to multi auth
if (Helper.opts['singleauth'] || Helper.opts['singleauthstate']) {
	if (!isCredsExist && isAuthSingleFileExist) {
		console.debug('- singleauth -', 'creds.json not found', 'compiling singleauth to multiauth...')
		await single2multi(authFile, authFolder, authState)
		console.debug('- singleauth -', 'compiled successfully')
		authState = await useMultiFileAuthState(authFolder)
	} else if (!isAuthSingleFileExist) {
		console.error('- singleauth -', 'singleauth file not found')
	}
}

var storeFile = `${Helper.opts._[0] || 'data'}.store.json`
store.readFromFile(storeFile)

// Logger
var logger = P({
	timestamp: () => `,"time":"${new Date().toJSON()}"`,
	level: Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone']
		? 'silent'
		: 'info'
}, stream).child({ class: 'baileys' })

/** @type {Map<string, any>} */
var conns = new Map()

// Cache pesan agar getMessage tidak return kosong terus
var msgCache = new Map()
function cacheMessage(key, message) {
	if (!key?.id) return
	msgCache.set(key.id, message)
	if (msgCache.size > 500) msgCache.delete(msgCache.keys().next().value)
}

// FIX 2: versi WA di-fetch SEKALI dan di-cache (fetch berulang = lambat & rawan gagal)
var cachedWaVersion = null
async function getWaVersion() {
	if (cachedWaVersion) return cachedWaVersion
	try {
		var { version } = await fetchLatestBaileysVersion()
		cachedWaVersion = version
		console.log('- using WA version -', version.join('.'))
	} catch (e) {
		console.error('- gagal fetch WA version, pakai default Baileys -', e?.message || e)
		cachedWaVersion = undefined // Baileys akan pakai fallback bawaannya
	}
	return cachedWaVersion
}

var askForNumber = {
	type: 'input',
	name: 'number',
	message: 'Please enter your mobile phone number: ',
	validate: value => {
		let regex = /^[-+\d\s]+$/
		if (regex.test(value)) return true
		return 'Please enter a valid phone number...\nexample: +62 811-1111-1111 or 6281111111111'
	}
}

function buildConnectionOptions(state, version) {
	return {
		// FIX 4: versi WA terbaru — tanpa ini server menolak (405/Connection Failure)
		...(version ? { version } : {}),
		auth: {
			creds: state.state.creds,
			keys: makeCacheableSignalKeyStore(state.state.keys, logger)
		},
		logger,
		// FIX 3: macOS('Desktop') — ubuntu('Chrome') memicu webSubPlatform WEB_BROWSER
		// yang DITOLAK WhatsApp untuk registrasi/pairing baru (error 405)
		browser: Browsers.macOS('Desktop'),
		markOnlineOnConnect: false,
		generateHighQualityLinkPreview: true,
		syncFullHistory: false,
		cache: new Map(),
		getMessage: async (key) => {
			if (msgCache.has(key.id)) return msgCache.get(key.id)
			return { conversation: '' }
		}
	}
}

function delay(ms) {
	return new Promise(resolve => setTimeout(resolve, ms))
}

async function start(oldSocket = null, opts = { store }) {
	var usePairing = !!(Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone'])
	var version = await getWaVersion()
	var connectionOptions = buildConnectionOptions(authState, version)

	var conn = makeWASocket(connectionOptions)

	console.clear()

	if (usePairing && !conn.authState.creds.registered) {
		// FIX 5: tanya nomor DULU, baru tunggu socket siap, baru minta kode.
		// requestPairingCode sebelum socket connect = koneksi error / kode tidak pernah keluar.
		var inq = await inquery.prompt(askForNumber)
		var phone = inq.number.replace(/[^0-9]/g, '')

		console.log('- menunggu koneksi ke WhatsApp... -')
		await delay(3000)

		try {
			var code = await conn.requestPairingCode(phone)
			console.log('\n===========================================')
			console.log('  KODE PAIRING: ' + code)
			console.log('  WA > Setelan > Perangkat Tertaut >')
			console.log('  "Tautkan dengan nomor telepon"')
			console.log('===========================================\n')
		} catch (e) {
			console.error('- gagal minta pairing code -', e?.message || e)
			console.error('- kemungkinan kena rate limit: tunggu 10-15 menit, rm -rf sessions, coba lagi -')
		}
	}

	HelperConnection(conn, { store: opts.store, logger })

	if (oldSocket) {
		conn.isInit = oldSocket.isInit
		conn.isReloadInit = oldSocket.isReloadInit
	}
	if (conn.isInit == null) {
		conn.isInit = false
		conn.isReloadInit = true
	}

	store.bind(conn.ev, { groupMetadata: conn.groupMetadata })
	await reload(conn, false, opts).then(success => console.log('- bind handler event -', success))

	return conn
}

var OldHandler = null

async function reload(conn, restartConnection, opts = {}) {
	if (!opts.handler) opts.handler = importFile(Helper.__filename(path.resolve('./handler.js'))).catch(console.error)
	if (opts.handler instanceof Promise) opts.handler = await opts.handler
	if (!opts.handler && OldHandler) opts.handler = OldHandler
	OldHandler = opts.handler

	var isReloadInit = !!conn.isReloadInit

	if (restartConnection) {
		try { conn.ws.close() } catch {}
		try { conn.ev.removeAllListeners() } catch {}
		Object.assign(conn, (await start(conn)) || {})
	}

	Object.assign(conn, getMessageConfig())

	if (!isReloadInit) {
		if (conn.handler) conn.ev.off('messages.upsert', conn.handler)
		if (conn.connectionUpdate) conn.ev.off('connection.update', conn.connectionUpdate)
		if (conn.credsUpdate) conn.ev.off('creds.update', conn.credsUpdate)
		if (conn.participantsUpdate) conn.ev.off('group-participants.update', conn.participantsUpdate)
	}

	if (opts.handler) {
		conn.handler = opts.handler.handler.bind(conn)
		conn.participantsUpdate = opts.handler.participantsUpdate.bind(conn)
	}

	if (!opts.isChild) conn.connectionUpdate = connectionUpdate.bind(conn)
	conn.credsUpdate = authState.saveCreds.bind(conn)

	conn.ev.on('messages.upsert', conn.handler)
	if (!opts.isChild) conn.ev.on('connection.update', conn.connectionUpdate)
	conn.ev.on('creds.update', conn.credsUpdate)
	conn.ev.on('group-participants.update', conn.participantsUpdate)

	conn.isReloadInit = false
	return true
}

var lastReconnectAt = 0
var RECONNECT_COOLDOWN = 5000
var reconnectAttempts = 0
var MAX_RECONNECT = 10

async function connectionUpdate(update) {
	var { connection, lastDisconnect, isNewLogin, qr } = update

	// QR hanya ada kalau TIDAK pakai pairing code
	if (qr && !this.authState?.creds?.registered) {
		console.log('\n=== Scan QR ini: WA > Setelan > Perangkat Tertaut > Tautkan Perangkat ===\n')
		qrcode.generate(qr, { small: true })
	}

	if (isNewLogin) this.isInit = true

	var code = lastDisconnect?.error?.output?.statusCode
		|| lastDisconnect?.error?.output?.payload?.statusCode

	if (connection === 'open') {
		reconnectAttempts = 0
		console.log('- opened connection -')
		global.timestamp.connect = new Date()
		if (db.data == null) await loadDatabase()
	}

	if (connection === 'close') {
		console.log('- connection closed -', 'code:', code)

		// FIX 6: 405 (Connection Failure) & 403 (Forbidden) JANGAN di-reconnect berulang —
		// itu bikin rate limit makin parah. Stop & kasih instruksi jelas.
		if (code === 405 || code === 403) {
			console.log('\n!!! Koneksi DITOLAK WhatsApp (code ' + code + ') !!!')
			console.log('Biasanya karena: sesi korup, versi WA ditolak, atau rate limit.')
			console.log('Solusi:')
			console.log('  1. Ctrl+C untuk stop')
			console.log('  2. rm -rf sessions')
			console.log('  3. Tunggu 10-15 menit')
			console.log('  4. node main.js  (untuk QR)  atau  node main.js --use_code (pairing)\n')
			return
		}

		var shouldStop = code === DisconnectReason.loggedOut
			|| code === DisconnectReason.badSession
			|| code === DisconnectReason.multideviceMismatch

		if (shouldStop) {
			console.log('- session invalid (code ' + code + '), jalankan: rm -rf sessions lalu scan/pairing ulang -')
			return
		}

		var shouldReconnect = code === DisconnectReason.restartRequired
			|| code === DisconnectReason.connectionClosed
			|| code === DisconnectReason.connectionLost
			|| code === DisconnectReason.timedOut
			|| !code

		if (shouldReconnect) {
			// Cegah loop reconnect tak berujung
			reconnectAttempts++
			if (reconnectAttempts > MAX_RECONNECT) {
				console.log('- reconnect gagal ' + MAX_RECONNECT + 'x, stop. Cek koneksi internet & hapus sessions. -')
				return
			}

			var now = Date.now()
			if (now - lastReconnectAt < RECONNECT_COOLDOWN) {
				console.log('- reconnect ditunda (cooldown) -')
				setTimeout(() => reload(this, true).catch(console.error), RECONNECT_COOLDOWN)
				return
			}
			lastReconnectAt = now
			console.log('- reconnecting... (percobaan ' + reconnectAttempts + ') -')
			await reload(this, true).catch(console.error)
		}
	}
}

function getMessageConfig() {
	return {
		welcome: 'Hai, @user!\nSelamat datang di grup @subject\n\n@desc',
		bye: 'Selamat tinggal @user!',
		spromote: '@user sekarang admin!',
		sdemote: '@user sekarang bukan admin!',
		sDesc: 'Deskripsi telah diubah ke \n@desc',
		sSubject: 'Judul grup telah diubah ke \n@subject',
		sIcon: 'Icon grup telah diubah!',
		sRevoke: 'Link group telah diubah ke \n@revoke'
	}
}

var conn = start(null, { store }).catch(console.error)

export default {
	start,
	reload,
	conn,
	conns,
	logger,
	authFolder,
	storeFile,
	authState,
	store,
	getMessageConfig,
	cacheMessage
}
