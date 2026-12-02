process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0'
process.on('uncaughtException', console.error)
process.on('unhandledRejection', console.error)

import './config.js'
import Connection from './lib/connection.js'
import Helper from './lib/helper.js'
import db, { loadDatabase } from './lib/database.js'
import clearTmp from './lib/clearTmp.js'
import { spawn } from 'child_process'
import { protoType, serialize } from './lib/simple.js'
import {
	plugins,
	loadPluginFiles,
	reload,
	pluginFolder,
	pluginFilter
} from './lib/plugins.js'
import axios from 'axios'
import fetch from 'node-fetch'
import former from 'form-data'
import fs from 'fs'
import cron from 'node-cron'
import toMs from 'ms'

// FIX: opts harus diambil dari Helper
var opts = Helper.opts

global.former = former
global.fetch = fetch
global.fs = fs
global.axios = axios
global.db = db
global.delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
global.plugins = plugins

var PORT = process.env.PORT || process.env.SERVER_PORT || 3000

protoType()
serialize()

// Assign semua value Helper ke global
Object.assign(global, {
	...Helper,
	timestamp: {
		start: Date.now()
	}
})

// FIX: await Connection.conn dengan try/catch
try {
	/** @type {import('./lib/connection.js').Socket} */
	global.conn = await Connection.conn
	if (!global.conn) {
		throw new Error('Connection.conn resolve ke undefined — cek log koneksi di atas')
	}
} catch (e) {
	console.error('❌ Gagal connect ke WhatsApp:', e?.message || e)
	console.error('Cek:')
	console.error('  1. QR sudah discan? (kalau belum, scan dulu)')
	console.error('  2. Folder sessions/ ada dan valid?')
	console.error('  3. Koneksi internet OK?')
	console.error('  4. Versi Baileys 7.x terinstall? (npm ls @whiskeysockets/baileys)')
	process.exit(1)
}
global.store = Connection.store

// load plugins
loadPluginFiles(pluginFolder, pluginFilter, {
	logger: global.conn.logger,
	recursiveRead: true
}).then(_ => console.log('Plugins loaded:', Object.keys(plugins).length))
	.catch(console.error)

if (db.data == null) {
	await loadDatabase()
}

async function expired() {
	var users = Object.keys(db.data.users)
	for (var jid of users) {
		var user = db.data.users[jid]
		if (user.banned) {
			if (Date.now() >= user.banexpired && user.banexpired !== 0) {
				user.banned = false
				user.banexpired = 0
			}
		}
		if (user.premium) {
			if (Date.now() >= user.expired) {
				await global.conn.reply(jid, 'hai\nmasa premium kamu sekarang sudah habis.\njika ingin memperpanjang lagi silahkan chat owner.\nterima kasih telah menggunakan bot :)\n' + `owner: @${global.nomorown || ''}`, null, {
					mentions: global.nomorown ? [global.nomorown + '@s.whatsapp.net'] : []
				}).catch(console.error)
				user.premium = false
				user.expired = 0
				user.tokenpremium = 0
				user.tokenfree = 0
				console.log(`masa premium ${user.name || jid} sudah habis`)
			}
		}
	}
}

async function petproduction() {
	var users = Object.keys(db.data.users)
	for (var jid of users) {
		var user = db.data.users[jid]
		if (!user.pet) user.pet = [
			{ petname: 'ayam', level: 0, production: 0, hasproduction: 0, active: false },
			{ petname: 'kucing', level: 0, production: 0, hasproduction: 0, active: false },
			{ petname: 'kambing', level: 0, production: 0, hasproduction: 0, active: false },
			{ petname: 'sapi', level: 0, production: 0, hasproduction: 0, active: false },
			{ petname: 'kuda', level: 0, production: 0, hasproduction: 0, active: false }
		]
		var active = user.pet.find(v => v.active == true)
		if (active) {
			user.mp += active.production
			active.hasproduction += active.production
		}
	}
}

cron.schedule('0 0 */12 * * *', () => {
	var users = Object.keys(db.data.users)
	for (var jid of users) {
		db.data.users[jid].limit = 50
	}
	console.log('Add Limit')
}, {
	scheduled: true,
	timezone: 'Asia/Jakarta'
})

cron.schedule('0 */2 * * * *', async () => {
	await expired()
}, {
	scheduled: true,
	timezone: 'Asia/Jakarta'
})

// Auto restart jika RAM mencapai batas (hanya jika dijalankan sebagai child process cluster)
var ramCheck = setInterval(() => {
	var ramUsage = process.memoryUsage().rss
	if (ramUsage >= global.ram_usage) {
		clearInterval(ramCheck)
		if (typeof process.send === 'function') process.send('reset')
		else console.log('[RAM] usage exceeded, please restart manually')
	}
}, 60 * 1000)

if (!opts['test']) {
	setInterval(async () => {
		await Promise.allSettled([
			db.data ? db.write() : Promise.reject('db.data is null'),
			(opts['autocleartmp'] || opts['cleartmp']) ? clearTmp() : Promise.resolve()
		]).catch(console.error)
		Connection.store.writeToFile(Connection.storeFile)
	}, 60 * 1000)
}

if (opts['server']) (await import('./server.js')).default(global.conn, PORT)

async function _quickTest() {
	var test = await Promise.all([
		spawn('ffmpeg'),
		spawn('ffprobe'),
		spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-filter_complex', 'color', '-frames:v', '1', '-f', 'webp', '-']),
		spawn('convert'),
		spawn('magick'),
		spawn('gm'),
		spawn('find', ['--version'])
	].map(p => {
		return Promise.race([
			new Promise(resolve => p.on('close', code => resolve(code !== 127))),
			new Promise(resolve => p.on('error', _ => resolve(false)))
		])
	}))
	var [ffmpeg, ffprobe, ffmpegWebp, convert, magick, gm, find] = test
	console.log(test)
	var s = global.support = { ffmpeg, ffprobe, ffmpegWebp, convert, magick, gm, find }
	Object.freeze(global.support)

	if (!s.ffmpeg) (global.conn?.logger || console).warn('Please install ffmpeg for sending videos (pkg install ffmpeg)')
	if (s.ffmpeg && !s.ffmpegWebp) (global.conn?.logger || console).warn('Stickers may not animated without libwebp on ffmpeg')
	if (!s.convert && !s.magick && !s.gm) (global.conn?.logger || console).warn('Stickers may not work without imagemagick')
}

_quickTest()
	.then(() => (global.conn?.logger?.info || console.log)('Quick Test Done'))
	.catch(console.error)

// FIX: Hapus setInterval clearTmp ganda — cukup yang di dalam if (!opts['test']) di atas
// Kalau mau tetap jalan tanpa flag, aktifkan dengan flag --autocleartmp
// setInterval(async () => {
// 	var a = await clearTmp().catch(console.error)
// 	console.log(a)
// }, 180000)
