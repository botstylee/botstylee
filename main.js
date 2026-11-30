process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0'
process.on('uncaughtException', console.error)

import './config.js'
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
import storeSystem from './lib/store.js'
import axios from 'axios'
import fetch from 'node-fetch'
import former from 'form-data'
import fs from 'fs'
import cron from 'node-cron'
import toMs from 'ms'

// === Global fallback (aman kalau config.js belum set) ===
global.opts = Helper.opts || {}
if (!global.prefix) global.prefix = Helper.prefix
if (!global.owner) global.owner = []
if (!global.mods) global.mods = []
if (!global.prems) global.prems = []
if (!global.nomorown) global.nomorown = (global.owner[0] && global.owner[0][0]) || ''
if (!global.ram_usage) global.ram_usage = 1024 * 1024 * 1024 // 1GB, sesuaikan

// ✅ Set global.store SEBELUM import connection.js
// ✅ store.js adalah implementasi kustom, bukan dari Baileys (yang sudah menghapus makeInMemoryStore)
if (!global.store) global.store = storeSystem.makeInMemoryStore()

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

// Assign all the value in the Helper to global
Object.assign(global, {
	...Helper,
	timestamp: {
		start: Date.now()
	}
})

// ✅ Dynamic import connection.js — setelah global.store, global.opts, dll. siap
const { default: Connection } = await import('./lib/connection.js')

// ✅ FIX: Jangan bungkus dengan Object.defineProperty. Cukup tunggu promise-nya
// dan assign langsung ke global.conn. Ini menghindari global.conn menjadi
// undefined jika Connection.conn resolve ke undefined (mis. error koneksi).
const connInstance = await Connection.conn
if (connInstance) {
	global.conn = connInstance
} else {
	console.warn('[main] Connection.conn resolved to undefined, bot might not be ready')
}

// load plugins (setelah conn siap, logger aman)
loadPluginFiles(pluginFolder, pluginFilter, {
	logger: global.conn?.logger || console,
	recursiveRead: true
}).then(_ => console.log(Object.keys(plugins)))
	.catch(console.error)

if (db.data == null) {
	await loadDatabase()
}

async function expired() {
	return new Promise(async (resolve, reject) => {
		try {
			var user = Object.keys(db.data.users)
			for (var jid of user) {
				var users = db.data.users[jid]
				if (users.banned) {
					if (Date.now() >= users.banexpired && users.banexpired !== 0) {
						users.banned = false
						users.banexpired = 0
					}
				}
				if (users.premium) {
					if (Date.now() >= users.expired) {
						var ownerNumber = typeof nomorown !== 'undefined' ? nomorown : (global.nomorown || '')
						// ✅ Guard global.conn + reply
						global.conn?.reply?.(jid,
							'hai\nmasa premium kamu sekarang sudah habis.\njika ingin memperpanjang lagi silahkan chat owner.\nterima kasih telah menggunakan bot :)\n' +
							`owner: @${ownerNumber}`,
							null,
							{ mentions: ownerNumber ? [ownerNumber + '@s.whatsapp.net'] : [] }
						)
						users.premium = false
						users.expired = 0
						users.tokenpremium = 0
						users.tokenfree = 0
						console.log(`masa premium ${jid} sudah habis`)
					}
				}
			}
		} catch (e) {
			console.error('[expired]', e)
		}
		resolve()
	})
}

async function petproduction() {
	return new Promise(async (resolve) => {
		try {
			var user = Object.keys(db.data.users)
			for (var jid of user) {
				var users = db.data.users[jid]
				if (!users.pet) users.pet = [{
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
				var activePet = users.pet.find(v => v.active == true)
				if (activePet) {
					users.mp = (users.mp || 0) + activePet.production
					activePet.hasproduction += activePet.production
				}
			}
		} catch (e) {
			console.error('[petproduction]', e)
		}
		resolve()
	})
}

cron.schedule('0 0 */12 * * *', () => {
	var useres = Object.keys(db.data.users)
	for (var jid of useres) {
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

// ✅ Cron pet production (opsional — hapus kalau tidak dipakai)
cron.schedule('0 */6 * * *', async () => {
	await petproduction()
}, {
	scheduled: true,
	timezone: 'Asia/Jakarta'
})

// Auto restart if ram usage has reached the limit
var ramCheck = setInterval(() => {
	var ramUsage = process.memoryUsage().rss
	if (ramUsage >= global.ram_usage) {
		clearInterval(ramCheck)
		try { process.send('reset') } catch {}
	}
}, 60 * 1000)

if (!global.opts['test']) {
	setInterval(async () => {
		await Promise.allSettled([
			db.data ? db.write() : Promise.reject('db.data is null'),
			(global.opts['autocleartmp'] || global.opts['cleartmp']) ? clearTmp() : Promise.resolve()
		])
		// ✅ Guard store.writeToFile
		if (global.store && typeof global.store.writeToFile === 'function') {
			global.store.writeToFile(Connection.storeFile || './store.json')
		}
	}, 60 * 1000)
}

if (global.opts['server']) (await import('./server.js')).default(global.conn, PORT)

// Quick Test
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

	if (!s.ffmpeg) (global.conn?.logger || console).warn('Please install ffmpeg for sending videos (pkg install ffmpeg)')
	if (s.ffmpeg && !s.ffmpegWebp) (global.conn?.logger || console).warn('Stickers may not animated without libwebp on ffmpeg (--enable-libwebp while compiling ffmpeg)')
	if (!s.convert && !s.magick && !s.gm) (global.conn?.logger || console).warn('Stickers may not work without imagemagick if libwebp on ffmpeg doesnt installed (pkg install imagemagick)')
}

setInterval(async () => {
	var a = await clearTmp()
	console.log(a)
}, 180000)

_quickTest()
	.then(() => (global.conn?.logger?.info || console.log)('Quick Test Done'))
	.catch(console.error)
