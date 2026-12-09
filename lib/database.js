// @ts-check
import Helper from './helper.js';
import {
	Low
} from 'lowdb';
import {
	JSONFile
} from 'lowdb/node';
import lodash from 'lodash';

var databaseUrl = Helper.opts['db'] || '';

/** @typedef {{ [Key: string]: { [Key: string]: any } }} DatabaseData */

/**
 * Struktur default database — semua key utama selalu ada,
 * jadi plugin tidak perlu cek undefined satu-satu.
 * @type {DatabaseData}
 */
var DEFAULT_DATA = {
	settings: {},
	users: {},
	chats: {},
	stats: {},
	sticker: {},
	game: {}
};

/**
 * Buat adapter sesuai opsi --db:
 *  - mongodb(+srv)://...  -> mongoDB / mongoDBV2 (flag --mongodbv2)
 *  - http(s)://...        -> cloudDBAdapter (REST json db)
 *  - kosong/lainnya       -> file JSON lokal
 *
 * DB_Adapters (yang memuat mongoose dkk.) hanya di-import saat benar-benar
 * dipakai — mode file JSON tidak perlu ikut memuat mongoose yang berat.
 * @param {string} url
 */
async function createAdapter(url) {
	if (/^mongodb(\+srv)?:\/\//i.test(url)) {
		var {
			mongoDB,
			mongoDBV2
		} = await import('./DB_Adapters/index.js');
		return Helper.opts['mongodbv2'] ? new mongoDBV2(url) : new mongoDB(url);
	}
	if (/^https?:\/\//i.test(url)) {
		var {
			cloudDBAdapter
		} = await import('./DB_Adapters/index.js');
		return new cloudDBAdapter(url);
	}
	return new JSONFile(`${Helper.opts._[0] ? Helper.opts._[0] + '_' : ''}database.json`);
}

var databaseAdapter = await createAdapter(databaseUrl);

/**
 * lowdb v7: constructor menerima defaultData — data tidak pernah null,
 * dan read() hanya menimpanya kalau adapter punya isi.
 * @type {Low<DatabaseData> & { chain?: import('lodash').ObjectChain<DatabaseData>, _read?: Promise<void> | null }}
 */
var database = new Low(databaseAdapter, DEFAULT_DATA);

// Penanda apakah read() dari adapter sudah pernah selesai.
// (Tidak bisa lagi mengandalkan `data !== null` seperti lowdb lama,
// karena di v7 data langsung terisi defaultData sejak constructor.)
var isLoaded = false;

await loadDatabase();

async function loadDatabase() {
	// Kalau ada proses load yang sedang berjalan, tunggu sampai selesai
	if (database._read) await database._read;
	if (isLoaded) return database.data;

	database._read = database.read().catch((e) => {
		console.error('- Database -', 'gagal membaca database, memakai data default:', e);
	});
	await database._read;
	database._read = null;

	// Merge: isi dari file/cloud + key default yang belum ada
	database.data = {
		...DEFAULT_DATA,
		...(database.data || {})
	};
	database.chain = lodash.chain(database.data);
	isLoaded = true;

	console.log('- Database loaded -');
	return database.data;
}

/**
 * Simpan database ke adapter (file/cloud/mongo).
 * Aman dipanggil berulang; menunggu load selesai dulu supaya
 * tidak menimpa data yang belum terbaca.
 */
async function saveDatabase() {
	if (database._read) await database._read;
	return database.write().catch(console.error);
}

export {
	databaseUrl,
	databaseAdapter,
	database,
	loadDatabase,
	saveDatabase
};

export default database;
