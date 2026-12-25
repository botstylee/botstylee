// @ts-check
import path from 'path'
import Helper from './helper.js'
import { HelperConnection } from './simple.js'
import importFile from './import.js'
import db, { loadDatabase } from './database.js'
import single2multi from './single2multi.js'
import storeSystem from './store.js'
import P from 'pino'
import pretty from 'pino-pretty'
import inquery from 'inquirer'
import qrcode from 'qrcode-terminal'

import makeWASocket, {
    DisconnectReason,
    fetchLatestWaWebVersion as versi,
    useMultiFileAuthState,
    proto
} from '@whiskeysockets/baileys'

var stream = pretty({ colorize: true })

var authFolder = Helper.opts._[0] ? `${Helper.opts._[0]}sessions` : 'sessions'
var authFile = `${Helper.opts._[0] || 'session'}.data.json`

var [isCredsExist, isAuthSingleFileExist, authState] = await Promise.all([
    Helper.checkFileExists(authFolder + '/creds.json'),
    Helper.checkFileExists(authFile),
    useMultiFileAuthState(authFolder)
])

var store = storeSystem.makeInMemoryStore()
var storeFile = `${Helper.opts._[0] || 'data'}.store.json`
store.readFromFile(storeFile)

const msgCache = new Map()
const MSG_CACHE_MAX = 500

function cacheMessage(key, message) {
    if (!key?.id || !message) return
    const cacheKey = `${key.remoteJid}|${key.id}|${key.fromMe ? '1' : '0'}`
    msgCache.set(cacheKey, message)
    if (msgCache.size > MSG_CACHE_MAX) {
        const first = msgCache.keys().next().value
        msgCache.delete(first)
    }
}

if (Helper.opts['singleauth'] || Helper.opts['singleauthstate']) {
    if (!isCredsExist && isAuthSingleFileExist) {
        await single2multi(authFile, authFolder, authState)
        authState = await useMultiFileAuthState(authFolder)
    } else if (!isAuthSingleFileExist) {
        console.error('- singleauth -', 'singleauth file not found')
    }
}

var logger = P({
    timestamp: () => `,"time":"${new Date().toJSON()}"`,
    level: Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone'] ? 'silent' : 'info'
}, stream).child({ class: 'baileys' })

var connectionOptions = {
    auth: authState.state,
    logger,
    browser: ['@botstylee / BOTSTYLEE', 'safari', '4.0.0'],
    getMessage: async (key) => {
        const cacheKey = `${key.remoteJid}|${key.id}|${key.fromMe ? '1' : '0'}`
        const cached = msgCache.get(cacheKey)
        if (cached) return proto.Message.create(cached)
        try {
            const stored = store.loadMessage(key.remoteJid, key.id, key.fromMe)
            if (stored?.message) {
                cacheMessage(key, stored.message)
                return proto.Message.create(stored.message)
            }
        } catch (e) {
            logger.debug({ err: e, key }, 'getMessage store lookup failed')
        }
        return proto.Message.create({})
    },
    patchMessageBeforeSending: (message) => {
        var requiresPatch = !!(message.buttonsMessage || message.templateMessage || message.listMessage)
        if (requiresPatch) {
            message = {
                viewOnceMessage: {
                    message: {
                        messageContextInfo: { deviceListMetadataVersion: 2, deviceListMetadata: {} },
                        ...message
                    }
                }
            }
        }
        return message
    }
}

var askForNumber = {
    type: 'input',
    name: 'number',
    message: 'Please enter your mobile phone number: ',
    validate: value => /^[-+\d\s]+$/.test(value) ? true : 'Please enter a valid phone number...'
}

var conns = new Map()
var isRestarting = false

async function start(oldSocket = null, opts = { store }) {
    var conn = makeWASocket({
        ...connectionOptions,
        ...opts.connectionOptions,
        version: (await versi()).version
    })

    if ((Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone']) && !conn.authState.creds.me) {
        var inq = await inquery.prompt(askForNumber)
        try {
            var code = await conn.requestPairingCode(inq.number.replace(/[^0-9]/g, ''))
            console.log('use this code in your whatsapp: ' + code)
        } catch (e) {
            console.error('[connection] requestPairingCode failed:', e?.message || e)
        }
    }

    HelperConnection(conn, { store, logger })

    try {
        store.bind(conn.ev, { groupMetadata: conn.groupMetadata })
    } catch (e) {
        console.error('[connection] Gagal bind store:', e?.message || e)
    }

    conn.ev.on('messages.upsert', (upsert) => {
        for (const msg of upsert.messages || []) {
            if (msg.key && msg.message) cacheMessage(msg.key, msg.message)
        }
    })

    if (oldSocket) {
        conn.isInit = oldSocket.isInit
        conn.isReloadInit = oldSocket.isReloadInit
    }
    if (conn.isInit == null) {
        conn.isInit = false
        conn.isReloadInit = true
    }

    await reload(conn, false, opts).then((success) => console.log('- bind handler event -', success))
    return conn
}

var OldHandler = null

async function reload(conn, restartConnection, opts = {}) {
    if (!opts.handler) {
        opts.handler = importFile(Helper.__filename(path.resolve('./handler.js'))).catch(console.error)
    }
    if (opts.handler instanceof Promise) opts.handler = await opts.handler
    if (!opts.handler && OldHandler) opts.handler = OldHandler
    OldHandler = opts.handler
    var isReloadInit = !!conn.isReloadInit

    if (restartConnection && !isRestarting) {
        isRestarting = true
        try {
            try { conn.ws.close() } catch {}
            conn.ev.removeAllListeners()
            var newConn = await start(conn, { store })
            if (newConn) Object.assign(conn, newConn)
        } catch (e) {
            console.error('[connection] restart failed:', e?.message || e)
        } finally {
            isRestarting = false
        }
    }

    var msgConfig = getMessageConfig()
    for (var key of ['welcome', 'bye', 'spromote', 'sdemote', 'sDesc', 'sSubject', 'sIcon', 'sRevoke']) {
        try {
            Object.defineProperty(conn, key, {
                value: msgConfig[key],
                writable: true,
                configurable: true,
                enumerable: true
            })
        } catch (e) {}
    }

    if (!isReloadInit) {
        if (conn.handler) conn.ev.off('messages.upsert', conn.handler)
        if (conn.connectionUpdate) conn.ev.off('connection.update', conn.connectionUpdate)
        if (conn.credsUpdate) conn.ev.off('creds.update', conn.credsUpdate)
        if (conn.participantsUpdate) conn.ev.off('group-participants.update', conn.participantsUpdate)
    }

    if (opts.handler) {
        if (typeof opts.handler.handler === 'function') {
            conn.handler = opts.handler.handler.bind(conn)
        } else {
            console.error('[connection] handler.handler bukan function, dilewati')
        }
        if (typeof opts.handler.participantsUpdate === 'function') {
            conn.participantsUpdate = opts.handler.participantsUpdate.bind(conn)
        } else {
            console.error('[connection] handler.participantsUpdate bukan function, dilewati')
        }
    }

    if (!opts.isChild) conn.connectionUpdate = connectionUpdate.bind(conn)
    conn.credsUpdate = authState.saveCreds.bind(conn)

    if (conn.handler) conn.ev.on('messages.upsert', conn.handler)
    if (!opts.isChild && conn.connectionUpdate) conn.ev.on('connection.update', conn.connectionUpdate)
    if (conn.credsUpdate) conn.ev.on('creds.update', conn.credsUpdate)
    if (conn.participantsUpdate) conn.ev.on('group-participants.update', conn.participantsUpdate)

    conn.isReloadInit = false
    return true
}

async function connectionUpdate(update) {
    var { connection, lastDisconnect, isNewLogin, qr } = update

    if (qr) {
        qrcode.generate(qr, { small: true })
        console.log('Scan QR di atas dengan WhatsApp (Linked Devices)')
    }

    if (isNewLogin) this.isInit = true

    var code = lastDisconnect?.error?.output?.statusCode
        || lastDisconnect?.error?.output?.payload?.statusCode

    if (code && code !== DisconnectReason.loggedOut && !isRestarting) {
        console.log('[connection] disconnected, code:', code, 'reconnecting...')
        await reload(this, true, { store }).catch(e => console.error('[connection] reload error:', e))
        global.timestamp.connect = new Date()
    } else if (code === DisconnectReason.loggedOut) {
        console.log('[connection] logged out, please re-scan QR')
    }

    if (connection == 'open') console.log('- opened connection -')
    if (db.data == null) loadDatabase()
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
    start, reload, conn, conns, logger, connectionOptions,
    authFolder, authState, store, storeFile, getMessageConfig
}
