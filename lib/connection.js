// @ts-check
import path from 'path';
import Helper from './helper.js';
import { HelperConnection } from './simple.js';
import importFile from './import.js';
import db, { loadDatabase } from './database.js';
import single2multi from './single2multi.js';
import P from 'pino';
import pretty from 'pino-pretty';
import inquery from 'inquirer';

var stream = pretty({ colorize: true })

import {
    DisconnectReason,
    default: makeWASocket,
    fetchLatestWaWebVersion as versi,
    useMultiFileAuthState,
    proto
} from '@whiskeysockets/baileys'

var authFolder = Helper.opts._[0] ? `${Helper.opts._[0]}sessions` : 'sessions'
var authFile = `${Helper.opts._[0] || 'session'}.data.json`

var [isCredsExist, isAuthSingleFileExist, authState] = await Promise.all([
    Helper.checkFileExists(authFolder + '/creds.json'),
    Helper.checkFileExists(authFile),
    useMultiFileAuthState(authFolder)
])

// Cache pesan untuk getMessage (retry & reaction)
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
        console.debug('- singleauth -', 'compiling...')
        await single2multi(authFile, authFolder, authState)
        authState = await useMultiFileAuthState(authFolder)
    } else if (!isAuthSingleFileExist) console.error('- singleauth -', 'file not found')
}

var logger = P({
    timestamp: () => `,"time":"${new Date().toJSON()}"`,
    level: Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone'] ? 'silent' : 'info'
}, stream).child({ class: 'baileys' })

var connectionOptions = {
    printQRInTerminal: Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone'] ? false : true,
    auth: authState.state,
    logger,
    browser: ['@findme-19 / milkita-bot', 'safari', '4.0.0'],
    getMessage: async (key) => {
        // Prioritas: cek cache, jika tidak ada return empty proto
        const cacheKey = `${key.remoteJid}|${key.id}|${key.fromMe ? '1' : '0'}`
        const cached = msgCache.get(cacheKey)
        if (cached) {
            return proto.Message.create(cached)
        }
        // Fallback: coba cari di store manual
        try {
            const stored = Connection?.store?.loadMessage?.(key.remoteJid, key.id)
            if (stored?.message) {
                cacheMessage(key, stored.message)
                return proto.Message.create(stored.message)
            }
        } catch {}
        return proto.Message.create({})
    },
    patchMessageBeforeSending: (message) => {
        var requiresPatch = !!(message.buttonsMessage || message.templateMessage || message.listMessage);
        if (requiresPatch) {
            message = {
                viewOnceMessage: {
                    message: {
                        messageContextInfo: { deviceListMetadataVersion: 2, deviceListMetadata: {} },
                        ...message,
                    },
                },
            };
        }
        return message;
    },
}

var askForNumber = {
    type: 'input', name: 'number', message: 'Please enter your mobile phone number: ',
    validate: value => /^[-+\d\s]+$/.test(value) ? true : 'Please enter a valid phone number...'
}

var conns = new Map();

async function start(oldSocket = null, opts = {}) {
    var conn = makeWASocket({
        ...connectionOptions,
        ...opts.connectionOptions,
        version: (await versi()).version,
    })

    console.clear()

    if ((Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone']) && !conn.authState.creds.me) {
        var inq = await inquery.prompt(askForNumber)
        console.log('use this code in your whatsapp: ' + await conn.requestPairingCode(inq.number.replace(/[^0-9]/g, "")))
    }

    HelperConnection(conn, { logger })

    // Cache pesan yang diterima untuk getMessage
    conn.ev.on('messages.upsert', (upsert) => {
        for (const msg of upsert.messages || []) {
            if (msg.key && msg.message) cacheMessage(msg.key, msg.message)
        }
    })

    if (oldSocket) {
        conn.isInit = oldSocket.isInit
        conn.isReloadInit = oldSocket.isReloadInit
    }
    if (conn.isInit == null) { conn.isInit = false; conn.isReloadInit = true }

    await reload(conn, false, opts).then((success) => console.log('- bind handler event -', success))
    return conn
}

var OldHandler = null;

async function reload(conn, restartConnection, opts = {}) {
    if (!opts.handler) opts.handler = importFile(Helper.__filename(path.resolve('./handler.js'))).catch(console.error)
    if (opts.handler instanceof Promise) opts.handler = await opts.handler;
    if (!opts.handler && OldHandler) opts.handler = OldHandler
    OldHandler = opts.handler
    var isReloadInit = !!conn.isReloadInit

    if (restartConnection) {
        try { conn.ws.close() } catch {}
        conn.ev.removeAllListeners()
        Object.assign(conn, await start(conn) || {})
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

async function connectionUpdate(update) {
    console.log(JSON.stringify(update, null, 2))
    var { connection, lastDisconnect, isNewLogin } = update
    if (isNewLogin) this.isInit = true
    var code = lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.output?.payload?.statusCode
    if (code && code !== DisconnectReason.loggedOut) {
        console.log(await reload(this, true).catch(console.error))
        global.timestamp.connect = new Date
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

var conn = start(null).catch(console.error)

export default {
    start, reload, conn, conns, logger, connectionOptions,
    authFolder, authState, getMessageConfig
}
