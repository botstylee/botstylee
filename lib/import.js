// @ts-check
// Inspired from https://github.com/nodejs/modules/issues/307#issuecomment-858729422

import Helper from './helper.js';

/**
 * Dynamic import dengan cache-busting.
 *
 * Dipakai connection.js untuk me-reload handler.js tanpa restart bot.
 * Cache-busting (?id=...) WAJIB — tanpa itu, import() mengembalikan
 * modul yang sama dari cache meskipun file di disk sudah diubah.
 *
 * @template T
 * @param {string} module Path file yang akan di-import
 * @returns {Promise<T>} Modul yang sudah di-resolve (default export jika ada)
 */
export default async function importLoader(module) {
  // Resolve path ke file:// URL — wajib di Windows, aman di POSIX
  var file = Helper.__filename(module, false);

  // Cache-busting via query string supaya Node selalu baca file terbaru.
  // Date.now() sudah cukup unik untuk reload manual;
  // Math.random() ditambahkan jaga-jaga kalau 2 reload terjadi di milidetik yang sama.
  var url = `${file}?id=${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  var module_;
  try {
    module_ = await import(url);
  } catch (error) {
    console.error('- import -', `gagal import "${module}":`, error);
    throw error; // lempar kembali supaya pemanggil (connection.js) tahu reload gagal
  }

  // Kalau modul punya default export, kembalikan itu; kalau tidak, kembalikan seluruh modul.
  var result = module_ && 'default' in module_ ? module_.default : module_;
  return result;
}
