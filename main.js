process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0'
process.on('uncaughtException', console.error)

import './config.js'
import Connection from './lib/connection.js'
import Helper from './lib/helper.js'
import db, {
	loadDatabase
} from './lib/database.js'
import clearTmp from './lib/clearTmp.js'
import {
	spawn
} from 'child_process'
import {
	protoType,
	serialize
} from './lib/simple.js'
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

global.former = former
global.fetch = fetch
global.fs = fs
global.axios = axios
global.db = db
global.delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
global.plugins = plugins
global.toMs = toMs

var PORT = process.env.PORT || process.env.SERVER_PORT || 3000

protoType()
serialize()

// Assign all the value in the Helper to global
Object.assign(global, {
	...Helper,
	timestamp: {
		start: Date.now()
	}
})

/** @type {import('./lib/connection.js').Socket} */
global.conn = Object.defineProperty(Connection, 'conn', {
	value: await Connection.conn,
	enumerable: true,
	configurable: true,
	writable: true
}).conn
global.store = Connection.store

loadPluginFiles(pluginFolder, pluginFilter, {
		logger: conn.logger,
		recursiveRead: true
	}).then(_ => console.log(Object.keys(plugins)))
	.catch(console.error)

if (db.data == null) {
	await loadDatabase()
}

// Unban user yang ban-nya sudah habis + notifikasi premium expired
async function expired() {
	var userIds = Object.keys(db.data.users)
	for (var jid of userIds) {
		var users = db.data.users[jid]
		if (users.banned) {
			if (Date.now() >= users.banexpired && users.banexpired !== 0) {
				users.banned = false
				users.banexpired = 0
			}
		}
		if (users.premium) {
			if (Date.now() >= users.expired) {
				var ownerJid = nomorown + '@s.whatsapp.net'
				conn.reply(
					jid,
					'hai\nmasa premium kamu sekarang sudah habis.\njika ingin memperpanjang lagi silahkan chat owner.\nterima kasih telah menggunakan bot :)\n' + `owner: @${nomorown}`,
					null, {
						mentions: [ownerJid]
					}
				)
				users.premium = false
				users.expired = 0
				users.tokenpremium = 0
				users.tokenfree = 0
				// PERBAIKAN: sebelumnya pakai `name` (tidak ada) → sekarang jid
				console.log(`masa premium ${jid} sudah habis`)
			}
		}
	}
}

// Produksi pet aktif → tambahkan ke mp user
async function petproduction() {
	var userIds = Object.keys(db.data.users)
	for (var jid of userIds) {
		var users = db.data.users[jid]
		// Inisialisasi pet hanya kalau benar-benar belum ada sama sekali
		if (!Array.isArray(users.pet) || users.pet.length === 0) users.pet = [{
			petname: 'ayam',
			level: 0,
			production: 0,
			hasproduction: 0,
			active: false
		}, {
			petname: 'kucing',
			level: 0,
			production: 0,
			hasproduction: 0,
			active: false
		}, {
			petname: 'kambing',
			level: 0,
			production: 0,
			hasproduction: 0,
			active: false
		}, {
			petname: 'sapi',
			level: 0,
			production: 0,
			hasproduction: 0,
			active: false
		}, {
			petname: 'kuda',
			level: 0,
			production: 0,
			hasproduction: 0,
			active: false
		}]
		var activePet = users.pet.find(v => v.active === true)
		if (activePet) {
			users.mp = (users.mp || 0) + activePet.production
			activePet.hasproduction = (activePet.hasproduction || 0) + activePet.production
		}
	}
}

// Reset limit semua user setiap 12 jam (00:00 dan 12:00)
cron.schedule('0 0 */12 * * *', () => {
	var userIds = Object.keys(db.data.users)
	for (var jid of userIds) {
		db.data.users[jid].limit = 50
	}
	console.log('Add Limit')
}, {
	scheduled: true,
	timezone: 'Asia/Jakarta'
})

// PERBAIKAN: jadwal cron diperbaiki → jalan setiap 2 jam, menit 0
// (sebelumnya '0 */2 * * * *' = setiap 2 jam tapi pada menit 0 juga — sebenarnya
//  tidak crash, tapi dibuat konsisten dan ditambah guard null + petproduction)
cron.schedule('0 */2 * * *', async () => {
	if (db.data == null) return
	try {
		await expired()
		await petproduction()
	} catch (e) {
		console.error('[cron expired/petproduction]', e)
	}
}, {
	scheduled: true,
	timezone: 'Asia/Jakarta'
})

// Auto restart jika penggunaan RAM melebihi batas (global.ram_usage dalam byte)
var ramCheck = setInterval(() => {
	var ramUsage = process.memoryUsage().rss
	if (ramUsage >= global.ram_usage) {
		clearInterval(ramCheck)
		process.send('reset')
	}
}, 60 * 1000)

// Auto-save database + store setiap menit
if (!opts['test']) {
	setInterval(async () => {
		await Promise.allSettled([
			db.data ? db.write() : Promise.reject('db.data is null'),
			(opts['autocleartmp'] || opts['cleartmp']) ? clearTmp() : Promise.resolve()
		])
		Connection.store.writeToFile(Connection.storeFile)
	}, 60 * 1000)
}

if (opts['server'])(await import('./server.js')).default(conn, PORT)

// Quick Test dependensi eksternal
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
			new Promise(resolve => {
				p.on('close', code => {
					resolve(code !== 127)
				})
			}),
			new Promise(resolve => {
				p.on('error', _ => resolve(false))
			})
		])
	}))
	var [ffmpeg, ffprobe, ffmpegWebp, convert, magick, gm, find] = test
	console.log(test)
	var s = global.support = {
		ffmpeg,
		ffprobe,
		ffmpegWebp,
		convert,
		magick,
		gm,
		find
	}
	Object.freeze(global.support)

	if (!s.ffmpeg)(conn?.logger || console).warn('Please install ffmpeg for sending videos (pkg install ffmpeg)')
	if (s.ffmpeg && !s.ffmpegWebp)(conn?.logger || console).warn('Stickers may not animated without libwebp on ffmpeg (--enable-libwebp while compiling ffmpeg)')
	if (!s.convert && !s.magick && !s.gm)(conn?.logger || console).warn('Stickers may not work without imagemagick if libwebp on ffmpeg doesnt isntalled (pkg install imagemagick)')
}

// PERBAIKAN: interval clearTmp sekarang dibungkus if !opts['test']
// (sebelumnya jalan juga di mode test, dan menulis ke tmp tanpa henti)
if (!opts['test']) {
	setInterval(async () => {
		try {
			var a = await clearTmp()
			console.log(a)
		} catch (e) {
			console.error('[clearTmp interval]', e)
		}
	}, 180000)
}

_quickTest()
	.then(() => (conn?.logger?.info || console.log)('Quick Test Done'))
	.catch(console.error)
