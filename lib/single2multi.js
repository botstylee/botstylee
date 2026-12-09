import fs from 'fs';
import path from 'path';
import { BufferJSON } from '@whiskeysockets/baileys';
import store from './store.js';

/**
 * Konversi session single-file lama (mis. session.data.json dari baileys lama)
 * ke format multi-file (folder session) yang dipakai useMultiFileAuthState.
 *
 * @param {string} fileSingle path file session lama
 * @param {string} folderMulti folder tujuan (multi-file auth state)
 * @param {Awaited<ReturnType<import('./store').MultiFileAuthStateStore>>} authState
 */
export default async function single2multi(fileSingle, folderMulti, authState) {
	// Folder tujuan wajib ada — writeFile gagal ENOENT kalau belum dibuat
	await fs.promises.mkdir(folderMulti, { recursive: true });

	// Session lama tidak ada berarti bot memang belum pernah login — bukan error
	if (!fs.existsSync(fileSingle)) {
		console.log(`[single2multi] '${fileSingle}' tidak ditemukan, konversi dilewati (login baru).`);
		return;
	}

	var parsed;
	try {
		parsed = JSON.parse(await fs.promises.readFile(fileSingle, 'utf8'), BufferJSON.reviver);
	} catch (e) {
		console.error(`[single2multi] Gagal membaca '${fileSingle}' (file rusak?):`, e.message);
		return;
	}

	var authSingleCreds = parsed.creds || {};
	var authSingleKeys = parsed.keys || {};

	var writeData = (data, file) => {
		return fs.promises.writeFile(
			path.join(folderMulti, store.fixFileName(file)),
			JSON.stringify(data, store.JSONreplacer)
		);
	};

	var getKeyByValue = (obj, value) => {
		return Object.keys(obj).find(key => obj[key] === value);
	};

	// BUG FIX: di kode lama hasil map berupa array [kategori, value] yang SELALU truthy,
	// jadi filter(Boolean) tidak membuang key yang tidak dikenal di KEY_MAP —
	// akibatnya muncul key "undefined" di auth state. Sekarang entry tanpa
	// kategori yang cocok dibuang (return null lalu difilter).
	var keys = Object.fromEntries(
		Object.entries(authSingleKeys)
			.map(([key, value]) => {
				var category = getKeyByValue(store.KEY_MAP, key);
				return (value && category) ? [category, value] : null;
			})
			.filter(Boolean)
	);

	await Promise.all([
		writeData(authSingleCreds, 'creds.json'),
		authState.state.keys.set(keys),
	]);

	console.log(`[single2multi] Session lama dikonversi ke '${folderMulti}' (${Object.keys(keys).length} kategori key, creds tersimpan).`);
}
