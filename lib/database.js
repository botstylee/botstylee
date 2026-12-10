import { resolve, dirname } from 'path'
import _fs from 'fs'
import { fileURLToPath } from 'url'
import lodash from 'lodash'

var fs = { ..._fs, ..._fs.promises }

var __dirname = dirname(fileURLToPath(import.meta.url))

// Lokasi file database (bisa dioverride lewat global.databaseFile sebelum modul ini di-import)
var DATABASE_FILE = global.databaseFile
	? resolve(global.databaseFile)
	: resolve(__dirname, '../database.json')

// Struktur awal database — handler.js mengisi detailnya sendiri per user/chat
var DEFAULT_DATA = {
	users: {},
	chats: {},
	stats: {},
	msgs: {},
	sticker: {},
	settings: {}
}

class Database {
	/**
	 * @param {string} filepath path ke file database
	 */
	constructor(filepath) {
		this.file = resolve(filepath)
		this.logger = console

		/** @type {object | null} */
		this._data = null
		this._readInProgress = null
		this._saveQueue = Promise.resolve()
	}

	get data() {
		return this._data
	}

	set data(value) {
		this._data = value
	}

	/** lodash chain dari data — dipakai beberapa plugin */
	get chain() {
		return lodash.chain(this._data)
	}

	/** Baca file database dari disk */
	async read() {
		if (this._readInProgress) return this._readInProgress
		this._readInProgress = (async () => {
			if (!_fs.existsSync(this.file)) {
				this._data = {}
				return this._data
			}
			try {
				var raw = await fs.readFile(this.file, 'utf-8')
				this._data = raw.trim() ? JSON.parse(raw) : {}
			} catch (e) {
				// File korup → backup lalu mulai dari kosong, jangan crash
				try {
					await fs.copyFile(this.file, this.file + '.bak')
					this.logger.error(`[database] file korup, dibackup ke ${this.file}.bak —`, e.message)
				} catch {}
				this._data = {}
			}
			return this._data
		})()
		try {
			return await this._readInProgress
		} finally {
			this._readInProgress = null
		}
	}

	/** Simpan data ke disk — antre, jadi aman dari tulis bersamaan */
	async save(data) {
		if (data) this._data = data
		if (!this._data) return
		var snapshot
		try {
			snapshot = JSON.stringify(this._data, null, 2)
		} catch (e) {
			this.logger.error('[database] data tidak bisa di-serialize —', e)
			return
		}
		this._saveQueue = this._saveQueue.then(async () => {
			var tmp = this.file + '.tmp'
			await fs.writeFile(tmp, snapshot)
			await fs.rename(tmp, this.file)
		}).catch(e => this.logger.error('[database] gagal menyimpan —', e))
		return this._saveQueue
	}

	/** Ganti seluruh isi data lalu simpan */
	async write(data) {
		this._data = data
		return this.save()
	}
}

var db = new Database(DATABASE_FILE)

/** Muat database dari disk dan isi nilai default yang kurang */
export async function loadDatabase() {
	if (db._readInProgress) await db._readInProgress
	if (db.data == null) await db.read()
	db.data = {
		...DEFAULT_DATA,
		...(db.data || {})
	}
	return db.data
}

// Jadikan global agar handler.js dan plugin bisa akses lewat global.db
if (!global.db) global.db = db

// Muat otomatis saat modul di-import — aman dipanggil ulang lewat loadDatabase()
await loadDatabase()

export { DATABASE_FILE }
export default db
