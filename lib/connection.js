// @ts-check
import path from 'path'
import P from 'pino'
import pretty from 'pino-pretty'
import inquery from 'inquirer'
import qrcode from 'qrcode-terminal'

import makeWASocket, {
    DisconnectReason,
    makeCacheableSignalKeyStore,
    useMultiFileAuthState,
    Browsers,
    fetchLatestWaWebVersion // FIX: Gunakan versi live dari web.whatsapp.com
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

var logger = P({
    timestamp: () => `,"time":"${new Date().toJSON()}"`,
    level: Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone']
        ? 'silent'
        : 'info'
}, stream).child({ class: 'baileys' })

var conns = new Map()

var msgCache = new Map()
function cacheMessage(key, message) {
    if (!key?.id) return
    msgCache.set(key.id, message)
    if (msgCache.size > 500) msgCache.delete(msgCache.keys().next().value)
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

function buildConnectionOptions(state) {
    return {
        auth: {
            creds: state.state.creds,
            keys: makeCacheableSignalKeyStore(state.state.keys, logger)
        },
        logger,
        browser: Browsers.macOS('Chrome'),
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

async function start(oldSocket = null, opts = { store }) {
    var usePairing = !!(Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone'])
    var connectionOptions = buildConnectionOptions(authState)

    // FIX: Ambil versi terbaru dari WhatsApp Web
    var { version } = await fetchLatestWaWebVersion()
    logger.info({ version }, 'using WhatsApp Web version')

    var conn = makeWASocket({
        ...connectionOptions,
        version // FIX: Terapkan versi terbaru
    })

    console.clear()

    if (usePairing && !conn.authState.creds.registered) {
        var inq = await inquery.prompt(askForNumber)
        var phone = inq.number.replace(/[^0-9]/g, '')
        var code = await conn.requestPairingCode(phone)
        console.log('use this code in your whatsapp: ' + code)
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

async function connectionUpdate(update) {
    var { connection, lastDisconnect, isNewLogin, qr } = update

    if (qr && !this.authState?.creds?.registered) {
        console.log('\n=== Scan QR ini di WhatsApp > Linked Devices ===\n')
        qrcode.generate(qr, { small: true })
    }

    if (isNewLogin) this.isInit = true

    var code = lastDisconnect?.error?.output?.statusCode
        || lastDisconnect?.error?.output?.payload?.statusCode

    if (connection === 'open') {
        console.log('- opened connection -')
        global.timestamp.connect = new Date()
        if (db.data == null) await loadDatabase()
    }

    if (connection === 'close') {
        console.log('- connection closed -', 'code:', code)

        var shouldStop = code === DisconnectReason.loggedOut
            || code === DisconnectReason.badSession
            || code === DisconnectReason.multideviceMismatch

        if (shouldStop) {
            console.log('- session invalid, silakan scan ulang / hapus folder sessions -')
            return
        }

        var shouldReconnect = code === DisconnectReason.restartRequired
            || code === DisconnectReason.connectionClosed
            || code === DisconnectReason.connectionLost
            || code === DisconnectReason.timedOut
            || !code

        if (shouldReconnect) {
            var now = Date.now()
            if (now - lastReconnectAt < RECONNECT_COOLDOWN) {
                console.log('- reconnect ditunda (cooldown) -')
                setTimeout(() => reload(this, true).catch(console.error), RECONNECT_COOLDOWN)
                return
            }
            lastReconnectAt = now
            console.log('- reconnecting... -')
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
