import { createReadStream, promises } from 'fs'
import { join } from 'path'
import { spawn } from 'child_process'
import { Readable } from 'stream'
import Helper from './helper.js'

var __dirname = Helper.__dirname(import.meta.url)

/**
 * @param {Buffer | Readable} buffer
 * @param {string[]} args
 * @param {string} ext
 * @param {string} ext2
 */
function ffmpeg(buffer, args = [], ext = '', ext2 = '') {
	return new Promise(async (resolve, reject) => {
		var tmp = join(__dirname, `../tmp/${Date.now()}.${ext}`)
		var out = `${tmp}.${ext2}`
		try {
			var isStream = Helper.isReadableStream(buffer)
			if (isStream) await Helper.saveStreamToFile(buffer, tmp)
			else await promises.writeFile(tmp, buffer)

			spawn('ffmpeg', ['-y', '-i', tmp, ...args, out])
				.once('error', async (e) => {
					await promises.unlink(tmp).catch(() => {})
					reject(e)
				})
				.once('close', async (code) => {
					try {
						await promises.unlink(tmp).catch(() => {})
						if (code !== 0) return reject(new Error(`ffmpeg exited with code ${code}`))
						var data = createReadStream(out)
						resolve({
							data,
							filename: out,
							async toBuffer() {
								var buffers = []
								for await (var chunk of data) buffers.push(chunk)
								return Buffer.concat(buffers)
							},
							async clear() {
								data.destroy()
								await promises.unlink(out).catch(() => {})
							}
						})
					} catch (e) {
						reject(e)
					}
				})
		} catch (e) {
			await promises.unlink(tmp).catch(() => {})
			reject(e)
		}
	})
}

/**
 * Convert Audio to Playable WhatsApp PTT (voice note)
 */
function toPTT(buffer, ext) {
	return ffmpeg(buffer, [
		'-vn',
		'-c:a', 'libopus',
		'-b:a', '128k',
		'-vbr', 'on',
		'-compression_level', '10'
	], ext, 'ogg')
}

/**
 * Convert Audio to Playable WhatsApp Audio (mp3)
 */
function toAudio(buffer, ext) {
	return ffmpeg(buffer, [
		'-vn',
		'-ac', '2',
		'-b:a', '128k',
		'-ar', '44100',
		'-f', 'mp3'
	], ext, 'mp3')
}

/**
 * Convert Video to WhatsApp Video (mp4)
 */
function toVideo(buffer, ext) {
	return ffmpeg(buffer, [
		'-c:v', 'libx264',
		'-c:a', 'aac',
		'-ab', '128k',
		'-ar', '44100',
		'-crf', '32',
		'-preset', 'slow'
	], ext, 'mp4')
}

export { toAudio, toPTT, toVideo, ffmpeg }
