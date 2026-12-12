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

var databaseAdapter = /https?:\/\//.test(databaseUrl) ?
    new cloudDBAdapter(databaseUrl) :
    /mongodb(\+srv)?:\/\//i.test(databaseUrl) ?
    (Helper.opts['mongodbv2'] ? new mongoDBV2(databaseUrl) : new mongoDB(databaseUrl)) :
    new JSONFile(`${Helper.opts._[0] ? Helper.opts._[0] + '_' : ''}database.json`)

/** @typedef {{ [Key: string]: {[Key: string]: any } }} DatabaseData */

// ✅ PERBAIKAN: lowdb v7 wajib defaultData sebagai argumen kedua
var defaultData = {
    settings: {},
    users: {},
    chats: {},
    stats: {},
    sticker: {},
    game: {}
}

var database = /** @type {Low<DatabaseData> & { chain: import('lodash').ObjectChain<DatabaseData>, _read: Promise<void> | void }} */
    (new Low(databaseAdapter, defaultData))

loadDatabase()

async function loadDatabase() {
    // Jika database sedang dibaca dari cloud, tunggu prosesnya selesai
    if (database._read) await database._read
    if (database.data !== null) return database.data

    database._read = database.read().catch(console.error)
    await database._read
    console.log('- Database loaded -')

    // Merge data dari file dengan default (jika file lama kurang field)
    database.data = {
        ...defaultData,
        ...(database.data || {})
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
