import Helper from './helper.js'
import { Low, JSONFile } from 'lowdb' // ✅ lowdb 3: keduanya dari package utama
import {
	cloudDBAdapter,
	mongoDB,
	mongoDBV2
} from './DB_Adapters/index.js'
import lodash from 'lodash'

// ✅ Guard: Helper.opts bisa saja belum terdefinisi saat top-level
var opts = (Helper && Helper.opts) || {}
var firstArg = opts._ && opts._[0] ? opts._[0] : ''

var databaseUrl = opts['db'] || ''

/** @type {any} */
var databaseAdapter
try {
	if (/https?:\/\//.test(databaseUrl)) {
		databaseAdapter = new cloudDBAdapter(databaseUrl)
	} else if (/mongodb(\+srv)?:\/\//i.test(databaseUrl)) {
		databaseAdapter = opts['mongodbv2']
			? new mongoDBV2(databaseUrl)
			: new mongoDB(databaseUrl)
	} else {
		databaseAdapter = new JSONFile(`${firstArg ? firstArg + '_' : ''}database.json`)
	}
} catch (e) {
	// ✅ Fallback ke JSONFile kalau adapter cloud/mongo gagal dibuat
	console.error('[database] gagal membuat adapter, fallback ke JSONFile:', e.message)
	databaseAdapter = new JSONFile(`${firstArg ? firstArg + '_' : ''}database.json`)
}

/** @typedef {{ [Key: string]: {[Key: string]: any } }} DatabaseData */
var database = /** @type {Low<DatabaseData> & { chain: import('lodash').ObjectChain<DatabaseData>, _read: Promise<void> | void }} */
	(new Low(databaseAdapter)) // ✅ lowdb 3: tanpa argumen kedua

// ✅ Jangan await di top-level; mulai load dan simpan promise-nya
database._read = loadDatabase()

async function loadDatabase() {
	try {
		// Jika sudah ada proses read lain, tunggu
		if (database._read && database._read !== arguments.callee._self) {
			// no-op; guard di bawah
		}
		if (database.data !== null && database.data !== undefined) return database.data
		await database.read()
		console.log('- Database loaded -')
	} catch (e) {
		console.error('[database] gagal read:', e.message)
	}

	if (!database.data) {
		database.data = {
			settings: {},
			users: {},
			chats: {},
			stats: {},
			sticker: {},
			game: {}
		}
	} else {
		database.data = {
			settings: {},
			users: {},
			chats: {},
			stats: {},
			sticker: {},
			game: {},
			...(database.data || {})
		}
	}

	database.chain = lodash.chain(database.data)

	return database.data
}

export {
	databaseUrl,
	databaseAdapter,
	database,
	loadDatabase
}

export default database
