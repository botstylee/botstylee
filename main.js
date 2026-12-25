process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0'
process.on('uncaughtException', console.error)

import './config.js'
import Connection from './lib/connection.js'
import Helper from './lib/helper.js'
import db, { loadDatabase } from './lib/database.js'
import clearTmp from './lib/clearTmp.js'
import { spawn } from 'child_process'
import { protoType, serialize } from './lib/simple.js'
import { plugins, loadPluginFiles, pluginFolder, pluginFilter } from './lib/plugins.js'
import axios from 'axios'
import fetch from 'node-fetch'
import former from 'form-data'
import fs from 'fs'
import cron from 'node-cron'

global.former = former
global.fetch = fetch
global.fs = fs
global.axios = axios
global.db = db
global.delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
global.plugins = plugins
global.ram_usage = global.ram_usage || 512 * 1024 * 1024

var PORT = process.env.PORT || process.env.SERVER_PORT || 3000
protoType()
serialize()

Object.assign(global, { ...Helper, timestamp: { start: Date.now() } })

// ✅ guard global.conn
try {
    global.conn = await Connection.conn
    if (!global.conn) {
        console.error('❌ Gagal connect ke WhatsApp. Cek QR atau koneksi.')
        process.exit(1)
    }
} catch (e) {
    console.error('❌ Error saat connect:', e?.message || e)
    process.exit(1)
}

global.store = Connection.store

loadPluginFiles(pluginFolder, pluginFilter, {
    logger: global.conn?.logger || console,
    recursiveRead: true
}).then(_ => console.log(Object.keys(plugins))).catch(console.error)

if (db.data == null) await loadDatabase()

async function expired() {
    var user = Object.keys(db.data.users)
    for (var jid of user) {
        var users = db.data.users[jid]
        if (users.banned && Date.now() >= users.banexpired && users.banexpired !== 0) {
            users.banned = false; users.banexpired = 0
        }
        if (users.premium && Date.now() >= users.expired) {
            try {
                global.conn?.reply?.(jid, `hai\nmasa premium kamu sudah habis.\njika ingin memperpanjang silahkan chat owner.\nterima kasih :)\nowner: @${global.nomorown}`, null, { mentions: [global.nomorown + '@s.whatsapp.net'] })
            } catch (e) {}
            users.premium = false; users.expired = 0; users.tokenpremium = 0; users.tokenfree = 0
        }
    }
}

cron.schedule('0 0 */12 * * *', () => {
    Object.keys(db.data.users).forEach(jid => db.data.users[jid].limit = 50)
    console.log('Add Limit')
}, { scheduled: true, timezone: "Asia/Jakarta" })

cron.schedule('0 */2 * * * *', async () => { await expired() }, { scheduled: true, timezone: "Asia/Jakarta" })

var ramCheck = setInterval(() => {
    if (process.memoryUsage().rss >= global.ram_usage) {
        clearInterval(ramCheck)
        process.send?.('reset')
    }
}, 60 * 1000)

if (!opts['test']) {
    setInterval(async () => {
        await Promise.allSettled([
            db.data ? db.write() : Promise.resolve(),
            (opts['autocleartmp'] || opts['cleartmp']) ? clearTmp() : Promise.resolve()
        ])
        if (Connection.store && Connection.storeFile) {
            try { Connection.store.writeToFile(Connection.storeFile) } catch (e) {}
        }
    }, 60 * 1000)
}

if (opts['server']) (await import('./server.js')).default(global.conn, PORT)

async function _quickTest() {
    var test = await Promise.all([
        spawn('ffmpeg', ['-version']),
        spawn('ffprobe', ['-version']),
        spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-filter_complex', 'color', '-frames:v', '1', '-f', 'webp', '-']),
        spawn('convert', ['-version']),
        spawn('magick', ['-version']),
        spawn('gm', ['-version']),
        spawn('find', ['--version'])
    ].map(p => Promise.race([
        new Promise(resolve => p.on('close', code => resolve(code !== 127))),
        new Promise(resolve => p.on('error', _ => resolve(false)))
    ])))
    var [ffmpeg, ffprobe, ffmpegWebp, convert, magick, gm, find] = test
    global.support = { ffmpeg, ffprobe, ffmpegWebp, convert, magick, gm, find }
    Object.freeze(global.support)
    if (!ffmpeg) (global.conn?.logger || console).warn('Install ffmpeg untuk video')
    if (ffmpeg && !ffmpegWebp) (global.conn?.logger || console).warn('Install libwebp untuk stiker animasi')
}

// ✅ Hapus duplikat setInterval clearTmp — sudah ditangani di atas
_quickTest().then(() => (global.conn?.logger?.info || console.log)('Quick Test Done')).catch(console.error)
