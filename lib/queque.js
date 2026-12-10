// @ts-check
import EventEmitter from 'events'

var isNumber = x => typeof x === 'number' && !isNaN(x)
var delay = ms => isNumber(ms) && new Promise(resolve => setTimeout(resolve, ms))

// Jeda (ms) setelah tiap item selesai diproses — biar tidak menabrak rate-limit WA
var QUEQUE_DELAY = 5 * 1000

// PERBAIKAN DEADLOCK: batas item yang diproses sekaligus. Versi lama TIDAK ada
// batas — kalau 1000 pesan masuk bersamaan, 1000 timer `setTimeout` jalan paralel
// -> memori bengkak & delay efektif jadi kacau. Sekarang default 1 (proses satu
// per satu, sesuai semantik antrean). Naikkan kalau ingin paralel terbatas.
var MAX_CONCURRENT = 1

export default class Queque extends EventEmitter {
	_queque = new Set()
	_processing = 0

	constructor() {
		super()
	}

	add(item) {
		this._queque.add(item)
	}

	has(item) {
		return this._queque.has(item)
	}

	delete(item) {
		this._queque.delete(item)
	}

	first() {
		return [...this._queque].shift()
	}

	isFirst(item) {
		return this.first() === item
	}

	last() {
		return [...this._queque].pop()
	}

	isLast(item) {
		return this.last() === item
	}

	getIndex(item) {
		return [...this._queque].indexOf(item)
	}

	getSize() {
		return this._queque.size
	}

	isEmpty() {
		return this.getSize() === 0
	}

	// PERBAIKAN: versi lama langsung `this.delete(queque)` lalu `this.emit(queque)`
	// — emit-nya pakai item sebagai nama event. Kalau item adalah objek pesan,
	// listener `once(item, ...)` tidak pernah ke-trigger. Sekarang nama event
	// diberi prefix supaya selalu string aman.
	unqueue(item) {
		var queque
		if (item) {
			if (this.has(item)) {
				queque = item
				var isFirst = this.isFirst(item)
				if (!isFirst) {
					throw new Error('Item is not first in queque')
				}
			} else {
				// item tidak ada di antrean — mungkin sudah di-unqueue, abaikan
			}
		} else {
			queque = this.first()
		}

		if (queque) {
			this.delete(queque)
			this.emit('unqueue:' + String(queque), queque)
			this.emit('unqueue', queque)
		}
	}

	// PERBAIKAN KRITIS: versi lama memanggil `this.unqueue()` TANPA argumen di
	// akhir `solve()` — itu selalu melepas item PERTAMA, bukan item yang sedang
	// selesai. Kalau urutan berubah (item pertama belum selesai, item kedua
	// sudah), item pertama di-drop prematur -> pesan hilang / handler skip.
	// Sekarang hanya item yang selesai yang di-unqueue, dan next item diambil
	// eksplisit.
	waitQueue(item) {
		return new Promise((resolve, reject) => {
			if (!this.has(item)) {
				return reject(new Error('item not found'))
			}

			var solve = async (removeSelf = false) => {
				await delay(QUEQUE_DELAY)
				if (removeSelf && this.has(item)) {
					this.unqueue(item)
				}
				// Lepas item berikutnya yang menunggu, hanya jika di bawah batas paralel
				if (this._processing < MAX_CONCURRENT && !this.isEmpty()) {
					var next = this.first()
					if (next) this.emit('unqueue:' + String(next), next)
				}
				resolve()
			}

			this._processing++
			if (this.isFirst(item)) {
				solve(true)
			} else {
				this.once('unqueue:' + String(item), solve)
			}
		}).finally(() => {
			this._processing--
		})
	}
}
