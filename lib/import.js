// inspired from https://github.com/nodejs/modules/issues/307#issuecomment-858729422

import Helper from './helper.js'

/**
 * Import module dengan cache busting (agar plugin bisa di-reload)
 *
 * ✅ OK: File ini tidak mengimpor API Baileys secara langsung.
 *         Sudah menggunakan ESM, sehingga kompatibel dengan Baileys 7.x (ESM-only).
 *         Mekanisme cache-busting dengan query string `?id=${Date.now()}`
 *         tetap valid dan tidak terpengaruh perubahan Baileys.
 *
 * @template T
 * @param {string} module
 * @returns {Promise<T>}
 */
export default async function importLoader(module) {
	try {
		module = Helper.__filename(module)

		// ✅ Coba import dengan cache-buster dulu
		let module_
		try {
			module_ = await import(`${module}?id=${Date.now()}`)
		} catch (e) {
			// Fallback: beberapa environment (mis. Windows path) tidak suka query string
			module_ = await import(module)
		}

		// ✅ Ambil default kalau ada; kalau namespace dengan default, pakai default
		if (module_ && typeof module_ === 'object') {
			if ('default' in module_) return module_.default
			// Kalau tidak ada default tapi ada satu export, tetap kembalikan namespace
			return module_
		}
		return module_
	} catch (e) {
		console.error(`[import] Gagal import '${module}':`, e && e.message ? e.message : e)
		throw e
	}
}

export const importFile = importLoader
