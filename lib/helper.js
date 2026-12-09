// @ts-check
import yargs from 'yargs';
import os from 'os';
import path from 'path';
import {
	fileURLToPath,
	pathToFileURL
} from 'url';
import {
	createRequire
} from 'module';
import fs from 'fs';
import {
	Readable
} from 'stream';

/**
 * Konversi path <-> file:// URL.
 * Di POSIX mengembalikan path biasa; di Windows mengembalikan file:// URL
 * (dynamic import() di Windows menolak path "C:\..." — harus URL).
 * @param {ImportMeta | string} pathURL
 * @param {boolean?} rmPrefix
 * @returns {string}
 */
var __filename = function filename(pathURL =
	import.meta, rmPrefix = os.platform() !== 'win32') {
	var p = /** @type {ImportMeta} */ (pathURL).url || /** @type {string} */ (pathURL);
	var isFileURL = /^file:\/\/\//.test(p);
	if (rmPrefix) return isFileURL ? fileURLToPath(p) : p;
	return isFileURL ? p : pathToFileURL(p).href;
};

/** @param {ImportMeta | string} pathURL */
var __dirname = function dirname(pathURL) {
	var dir = __filename(pathURL, true);
	var regex = /\/$/;
	return regex.test(dir) ?
		dir : fs.existsSync(dir) &&
		fs.statSync(dir).isDirectory() ?
		dir.replace(regex, '') :
		path.dirname(dir);
};

/** @param {ImportMeta | string} dir */
var __require = function require(dir =
	import.meta) {
	var p = /** @type {ImportMeta} */ (dir).url || /** @type {string} */ (dir);
	return createRequire(p);
};

/** @param {string} file */
var checkFileExists = (file) => fs.promises.access(file, fs.constants.F_OK).then(() => true).catch(() => false);

/** @param {string} file */
var checkFileExistsSync = (file) => fs.existsSync(file);

/**
 * Bangun URL API + query + apikey.
 * `name` bisa key dari global.APIs atau URL mentah.
 * @type {(name: string, path: string, query: { [Key: string]: any }, apikeyqueryname?: string) => string}
 */
var API = (name, path = '/', query = {}, apikeyqueryname) => {
	var APIs = global.APIs || {};
	var APIKeys = global.APIKeys || {};
	var base = (name in APIs ? APIs[name] : name) + path;

	/** @type {[string, any][]} */
	var entries = Object.entries(query || {}).filter(([, v]) => v !== undefined && v !== null);
	if (apikeyqueryname) {
		var keyName = name in APIs ? APIs[name] : name;
		var key = APIKeys[keyName];
		if (key) entries.push([apikeyqueryname, key]);
	}
	return entries.length ? base + '?' + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])) : base;
};

/** @type {ReturnType<yargs.Argv['parse']>} */
var opts = yargs(process.argv.slice(2)).exitProcess(false).parse();

/**
 * Escape karakter spesial regex — versi lama tidak meng-escape beberapa karakter
 * dengan konsisten, yang bisa bikin regex prefix rusak.
 * @param {string} str
 */
function escapeRegExp(str) {
	return str.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
}

// NOTE: prefix default diawali karakter tak terlihat U+200E (Left-To-Right Mark).
// Itu DISENGAJAKAN dari desain asli bot — JANGAN dihapus saat membersihkan kode,
// karena regex prefix ikut berubah.
var DEFAULT_PREFIX = '‎/!#$%+£¢€¥^°=¶∆×÷π√✓©®:;?&.\\';
var prefix = new RegExp('^[' + escapeRegExp(opts['prefix'] || DEFAULT_PREFIX) + ']');

/**
 * Simpan stream ke file.
 * Versi lama: reject() tanpa error, dan TIDAK mendengarkan error dari stream sumber
 * — kalau sumber error di tengah jalan, promise menggantung selamanya (bot diam saja).
 * @param {Readable} stream
 * @param {string} file
 * @returns {Promise<void>}
 */
var saveStreamToFile = (stream, file) => new Promise((resolve, reject) => {
	var writable = fs.createWriteStream(file);
	var done = false;
	var fail = (err) => {
		if (done) return;
		done = true;
		writable.destroy();
		reject(err);
	};
	stream.once('error', fail);
	writable.once('error', fail);
	writable.once('finish', () => {
		if (done) return;
		done = true;
		resolve();
	});
	stream.pipe(writable);
});

/**
 * Cek apakah sesuatu adalah readable stream Node yang masih hidup.
 * Versi lama menyalin util internal Node yang bergantung pada `Stream.isReadable`
 * (fungsi yang sudah deprecated/dihapus di Node baru) — sekarang deteksi sederhana
 * yang stabil di Node 20+.
 * @param {any} stream
 * @returns {boolean}
 */
var isReadableStream = (stream) => {
	if (!stream || typeof stream !== 'object') return false;
	if (stream instanceof Readable) return !stream.destroyed;
	return !!(
		typeof stream.pipe === 'function' &&
		typeof stream.on === 'function' &&
		stream.readable !== false &&
		!stream.destroyed
	);
};

export default {
	__filename,
	__dirname,
	__require,
	checkFileExists,
	checkFileExistsSync,
	API,

	saveStreamToFile,
	isReadableStream,

	opts,
	prefix,
};
