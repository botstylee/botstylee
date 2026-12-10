import Helper from './helper.js'
import {
	promises as fs
} from 'fs'
import {
	tmpdir,
	platform
} from 'os'
import {
	join
} from 'path'

// File di tmp/ yang lebih tua dari ini akan dihapus (default 3 menit)
var TIME = 1000 * 60 * 3

// PERBAIKAN: Helper.__dirname menerima URL string, bukan objek import.meta.
// Versi lama `Helper.__dirname(import.meta)` -> __dirname jadi path aneh /
// undefined -> clearTmp membaca folder salah (atau crash di readdir).
var __dirname = Helper.__dirname(import.meta.url)

export default async function clearTmp() {
	var tmp = [tmpdir(), join(__dirname, '../tmp')]
	var filename = []

	// PERBAIKAN: kalau folder tmp/ belum ada (instalasi baru), readdir reject.
	// Sekarang tiap folder dicek ada-tidaknya dulu, kalau tidak ada dibuat otomatis.
	await Promise.allSettled(tmp.map(async (dir) => {
		try {
			await fs.access(dir)
		} catch (e) {
			try {
				await fs.mkdir(dir, {
					recursive: true
				})
			} catch (e2) {}
			return
		}
		var files = await fs.readdir(dir)
		for (var file of files) filename.push(join(dir, file))
	}))

	return await Promise.allSettled(filename.map(async (file) => {
		var stat
		try {
			stat = await fs.stat(file)
		} catch (e) {
			// file bisa saja hilang antara readdir dan stat — abaikan
			return
		}
		if (stat.isFile() && (Date.now() - stat.mtimeMs >= TIME)) {
			// Di Windows, cek file tidak sedang terbuka sebelum unlink
			// (Node tidak bisa hapus file yang di-lock).
			if (platform() === 'win32') {
				var fileHandle
				try {
					fileHandle = await fs.open(file, 'r+')
				} catch (e) {
					console.error('[clearTmp]', e, 'Skipping', file)
					return e
				} finally {
					await fileHandle?.close()
				}
			}
			try {
				await fs.unlink(file)
			} catch (e) {
				// PERBAIKAN: unlink bisa gagal (race condition, permission).
				// Versi lama biarkan rejection menggema ke log tanpa konteks.
				console.error('[clearTmp] gagal hapus', file, e?.message || e)
			}
		}
	}))
}
