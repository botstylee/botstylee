import Helper from './helper.js'
import { Low, JSONFile } from 'lowdb'
import {
	cloudDBAdapter,
	mongoDB,
	mongoDBV2
} from './DB_Adapters/index.js'
import lodash from 'lodash'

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
	console.error('[database] gagal membuat adapter, fallback ke JSONFile:', e.message)
	databaseAdapter = new JSONFile(`${firstArg ? firstArg + '_' : ''}database.json`)
}

/** @typedef {{ [Key: string]: {[Key: string]: any } }} DatabaseData */
var database = /** @type {Low<DatabaseData> & { chain: import('lodash').ObjectChain<DatabaseData>, _read: Promise<void> | void }} */
	(new Low(databaseAdapter))

// ✅ FIX: Inisialisasi chain dengan data kosong agar tidak undefined sebelum read selesai
database.chain = lodash.chain(database.data || {})

// ✅ FIX: Mulai load dan simpan promise-nya
database._read = loadDatabase()

async function loadDatabase() {
	try {
		if (database.data !== null && database.data !== undefined) return database.data
		await database.read()
		console.log('- Database loaded -')
	} catch (e) {
		console.error('[database] gagal read:', e.message)
	}

	// ✅ FIX: Pastikan struktur data default selalu ada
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

	// ✅ FIX: Selalu perbarui chain setelah data di-set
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
