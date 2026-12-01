import Helper from './helper.js'
import { Low } from 'lowdb'
import { JSONFile } from 'lowdb/node'
import {
	cloudDBAdapter,
	mongoDB,
	mongoDBV2
} from './DB_Adapters/index.js'
import lodash from 'lodash'

var databaseUrl = Helper.opts['db'] || ''
var databaseAdapter = /https?:\/\//.test(databaseUrl)
	? new cloudDBAdapter(databaseUrl)
	: /mongodb(\+srv)?:\/\//i.test(databaseUrl)
		? (Helper.opts['mongodbv2'] ? new mongoDBV2(databaseUrl) : new mongoDB(databaseUrl))
		: new JSONFile(`${Helper.opts._[0] ? Helper.opts._[0] + '_' : ''}database.json`)

/** @typedef {{ [Key: string]: {[Key: string]: any } }} DatabaseData */

var defaultData = {
	settings: {},
	users: {},
	chats: {},
	stats: {},
	sticker: {},
	game: {}
}

var database = new Low(databaseAdapter, { ...defaultData })

var loadingPromise = null

async function loadDatabase() {
	if (database.data !== null && database.data !== undefined) {
		return database.data
	}
	if (loadingPromise) return loadingPromise

	loadingPromise = (async () => {
		try {
			await database.read()
		} catch (e) {
			console.error('Gagal baca database, pakai data default:', e)
		}
		database.data = {
			...defaultData,
			...(database.data || {})
		}
		database.chain = lodash.chain(database.data)
		console.log('- Database loaded -')
		return database.data
	})()

	try {
		return await loadingPromise
	} finally {
		loadingPromise = null
	}
}

export {
	databaseUrl,
	databaseAdapter,
	database,
	loadDatabase
}

export default database
