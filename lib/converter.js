// @ts-check
import {
	createReadStream,
	createWriteStream,
	promises,
	ReadStream
} from 'fs';
import {
	join
} from 'path';
import {
	spawn
} from 'child_process';
import {
	Readable
} from 'stream';
import Helper from './helper.js';

var __dirname = Helper.__dirname(import.meta.url);

var TMP_DIR = join(__dirname, '../tmp');
var tmpReady = false;

/**
 * Pastikan folder tmp ada — tanpa ini writeFile gagal kalau folder belum dibuat manual.
 */
async function ensureTmpDir() {
	if (tmpReady) return;
	await promises.mkdir(TMP_DIR, {
		recursive: true
	});
	tmpReady = true;
}

/**
 * Nama file unik — Date.now() saja bisa bentrok kalau 2 konversi jalan di milidetik yang sama.
 * @param {string} ext
 */
function randomName(ext = '') {
	return join(TMP_DIR, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${ext ? '.' + ext.replace(/^\./, '') : ''}`);
}

/**
 * @param {any} input
 */
function isStream(input) {
	return input instanceof Readable || (input != null && typeof input.pipe === 'function');
}

/**
 * Simpan input (Buffer atau Stream) ke file. Versi lokal, tidak lagi bergantung
 * pada Helper.saveStreamToFile — lebih aman dan error stream ikut tertangkap.
 * @param {Buffer | Readable} input
 * @param {string} dest
 */
function saveInputToFile(input, dest) {
	return new Promise((resolve, reject) => {
		if (isStream(input)) {
			var writable = createWriteStream(dest);
			// @ts-ignore
			input.once('error', reject);
			writable.once('error', reject);
			writable.once('finish', resolve);
			// @ts-ignore
			input.pipe(writable);
		} else {
			promises.writeFile(dest, /** @type {Buffer} */ (input)).then(resolve, reject);
		}
	});
}

/**
 * Jalankan ffmpeg: file -> file.
 * @param {Buffer | Readable} buffer
 * @param {string[]} args
 * @param {string} ext
 * @param {string} ext2
 * @returns {Promise<{
 *  data: ReadStream;
 *  filename: string;
 *  toBuffer: () => Promise<Buffer>;
 *  clear: () => Promise<void>;
 * }>}
 */
function ffmpeg(buffer, args = [], ext = '', ext2 = '') {
	return new Promise(async (resolve, reject) => {
		var tmp;
		try {
			await ensureTmpDir();
			tmp = randomName(ext);
			var out = `${tmp}.${ext2}`;

			await saveInputToFile(buffer, tmp);

			/** @type {Buffer[]} */
			var stderrChunks = [];
			var proc = spawn('ffmpeg', [
				'-hide_banner',
				'-y',
				'-i', tmp,
				...args,
				out
			]);
			// Simpan stderr supaya kalau gagal, pesan error ffmpeg-nya kelihatan
			proc.stderr.on('data', (chunk) => stderrChunks.push(chunk));

			proc.once('error', async (err) => {
				// ffmpeg tidak terinstall / tidak ada di PATH — bersihkan tmp sebelum reject
				if (tmp) await promises.rm(tmp, {
					force: true
				}).catch(() => {});
				reject(new Error(`ffmpeg gagal dijalankan: ${err.message} — pastikan ffmpeg sudah terinstall dan ada di PATH`));
			});

			proc.once('close', async (code) => {
				try {
					await promises.rm(tmp, {
						force: true
					});
					if (code !== 0) {
						var stderr = Buffer.concat(stderrChunks).toString().trim();
						return reject(new Error(`ffmpeg keluar dengan code ${code}\n${stderr}`));
					}
					var data = createReadStream(out);
					resolve({
						data,
						filename: out,
						async toBuffer() {
							// Baca langsung dari file — aman dipanggil berkali-kali,
							// tidak bergantung stream 'data' yang sekali pakai
							return promises.readFile(out);
						},
						async clear() {
							data.destroy();
							await promises.rm(out, {
								force: true
							});
						}
					});
				} catch (e) {
					reject(e);
				}
			});
		} catch (e) {
			if (tmp) await promises.rm(tmp, {
				force: true
			}).catch(() => {});
			reject(e);
		}
	});
}

/**
 * Convert Audio ke WhatsApp PTT (voice note)
 * @param {Buffer} buffer Audio Buffer
 * @param {string} ext File Extension
 * @returns {ReturnType<typeof ffmpeg>}
 */
function toPTT(buffer, ext) {
	return ffmpeg(buffer, [
		'-vn',
		'-c:a', 'libopus',
		'-b:a', '128k',
		'-vbr', 'on',
	], ext, 'ogg');
}

/**
 * Convert Audio ke WhatsApp Audio (opus)
 * @param {Buffer} buffer Audio Buffer
 * @param {string} ext File Extension
 * @returns {ReturnType<typeof ffmpeg>}
 */
function toAudio(buffer, ext) {
	return ffmpeg(buffer, [
		'-vn',
		'-c:a', 'libopus',
		'-b:a', '128k',
		'-vbr', 'on',
		'-compression_level', '10'
	], ext, 'opus');
}

/**
 * Convert Audio ke MP3 — untuk fitur download/play musik
 * @param {Buffer} buffer Audio Buffer
 * @param {string} ext File Extension
 * @returns {ReturnType<typeof ffmpeg>}
 */
function toMp3(buffer, ext) {
	return ffmpeg(buffer, [
		'-vn',
		'-c:a', 'libmp3lame',
		'-b:a', '192k',
	], ext, 'mp3');
}

/**
 * Convert Video ke MP4 yang pasti bisa diputar di WhatsApp
 * @param {Buffer} buffer Video Buffer
 * @param {string} ext File Extension
 * @returns {ReturnType<typeof ffmpeg>}
 */
function toVideo(buffer, ext) {
	return ffmpeg(buffer, [
		'-c:v', 'libx264',
		'-c:a', 'aac',
		'-ab', '128k',
		'-ar', '44100',
		'-crf', '32',
		'-preset', 'slow',
		// yuv420p = wajib, banyak video gagal putar di HP tanpa ini
		'-pix_fmt', 'yuv420p',
		// faststart = video bisa langsung diputar sebelum selesai download
		'-movflags', '+faststart'
	], ext, 'mp4');
}

/**
 * Convert Gambar/Video ke WebP siap sticker (512x512, transparan).
 * Untuk video/gif: dipotong maksimal 10 detik (batas sticker animasi WhatsApp).
 * @param {Buffer} buffer Gambar/Video Buffer
 * @param {string} ext File Extension (jpg, png, mp4, gif, ...)
 * @returns {ReturnType<typeof ffmpeg>}
 */
function toWebp(buffer, ext) {
	var isImage = /^(jpe?g|png|webp)$/i.test(ext || '');
	return ffmpeg(buffer, [
		'-vcodec', 'libwebp',
		'-vf', "scale='min(512,iw)':min'(512,ih)':force_original_aspect_ratio=decrease,fps=15,pad=512:512:-1:-1:color=white@0.0,split[a][b];[a]palettegen=reserve_transparent=on:transparency_color=ffffff[p];[b][p]paletteuse",
		'-loop', '0',
		// Trim 10 detik hanya untuk input video/gif — gambar statis tidak perlu
		...(isImage ? [] : ['-ss', '00:00:00', '-t', '00:00:10']),
		'-preset', 'default',
		'-an',
		'-vsync', '0'
	], ext, 'webp');
}

/**
 * Convert WebP/Gambar/Frame video ke PNG — untuk fitur .toimg
 * @param {Buffer} buffer WebP/Gambar/Video Buffer
 * @param {string} ext File Extension
 * @returns {ReturnType<typeof ffmpeg>}
 */
function toImg(buffer, ext) {
	return ffmpeg(buffer, [
		'-frames:v', '1',
		'-update', '1',
		'-vcodec', 'png'
	], ext, 'png');
}

export {
	toAudio,
	toPTT,
	toMp3,
	toVideo,
	toWebp,
	toImg,
	ffmpeg,
};
