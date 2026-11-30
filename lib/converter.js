import {
    createReadStream,
    promises
} from 'fs'
import {
    join
} from 'path'
import {
    spawn
} from 'child_process'
import {
    Readable
} from 'stream'
import Helper from './helper.js'

var __dirname = Helper.__dirname(import.meta.url)

/**
 * Konversi media menggunakan FFmpeg.
 * ✅ FIX: Fungsi ini tidak terpengaruh migrasi Baileys 7.x karena hanya
 *         bergantung pada binary FFmpeg di sistem, bukan API Baileys.
 *         Pastikan `ffmpeg` tersedia di PATH.
 *
 * @param {Buffer | Readable} buffer
 * @param {string[]} args
 * @param {string} ext
 * @param {string} ext2
 * @returns {Promise<{
 *  data: import('fs').ReadStream;
 *  filename: string;
 *  toBuffer: () => Promise<Buffer>;
 *  clear: () => Promise<void>;
 * }>}
 */
function ffmpeg(buffer, args = [], ext = '', ext2 = '') {
    return new Promise((resolve, reject) => {
        (async () => {
            var tmp, out
            try {
                tmp = join(__dirname, `../tmp/${Date.now()}.${ext}`)
                out = `${tmp}.${ext2}`

                // ✅ FIX: Pastikan folder tmp ada sebelum menulis
                await promises.mkdir(join(__dirname, '../tmp'), { recursive: true }).catch(() => {})

                var isStream = Helper.isReadableStream(buffer)
                if (isStream) await Helper.saveStreamToFile(buffer, tmp)
                else await promises.writeFile(tmp, buffer)

                var proc = spawn('ffmpeg', [
                    '-y',
                    '-i', tmp,
                    ...args,
                    out
                ], {
                    stdio: 'ignore' // sembunyikan output ffmpeg
                })

                var settled = false
                var finish = (err, result) => {
                    if (settled) return
                    settled = true
                    if (err) reject(err)
                    else resolve(result)
                }

                proc.once('error', (err) => {
                    promises.unlink(tmp).catch(() => {})
                    finish(err)
                })

                proc.once('close', async (code) => {
                    if (settled) return
                    try {
                        await promises.unlink(tmp).catch(() => {})
                        if (code !== 0) return finish(new Error(`FFmpeg exited with code ${code}`))

                        var data = createReadStream(out)
                        finish(null, {
                            data,
                            filename: out,
                            async toBuffer() {
                                // Kalau stream sudah dikonsumsi sebagian, baca ulang dari file
                                if (data.destroyed || data.readableEnded) {
                                    return await promises.readFile(out)
                                }
                                var buffers = []
                                for await (var chunk of data) buffers.push(chunk)
                                return Buffer.concat(buffers)
                            },
                            async clear() {
                                try { data.destroy() } catch {}
                                await promises.unlink(out).catch(() => {})
                            }
                        })
                    } catch (e) {
                        finish(e)
                    }
                })
            } catch (e) {
                if (tmp) promises.unlink(tmp).catch(() => {})
                reject(e)
            }
        })()
    })
}

/**
 * Convert Audio to Playable WhatsApp Voice Note (PTT)
 * Output: OGG/Opus — sesuai mimetype `audio/ogg; codecs=opus` di simple.js
 * @param {Buffer} buffer Audio Buffer
 * @param {String} ext File Extension
 * @returns {ReturnType<typeof ffmpeg>}
 */
function toAudio(buffer, ext) {
    return ffmpeg(buffer, [
        '-vn',
        '-c:a', 'libopus',
        '-b:a', '128k',
        '-vbr', 'on',
        '-compression_level', '10'
    ], ext, 'ogg')
}

/**
 * Alias toAudio — untuk kompatibilitas pemanggil yang memakai nama toPTT
 * @param {Buffer} buffer
 * @param {String} ext
 * @returns {ReturnType<typeof ffmpeg>}
 */
function toPTT(buffer, ext) {
    return toAudio(buffer, ext)
}

/**
 * Convert Audio to Playable WhatsApp Video
 * @param {Buffer} buffer Video Buffer
 * @param {String} ext File Extension
 * @returns {ReturnType<typeof ffmpeg>}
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

export {
    toAudio,
    toPTT,
    toVideo,
    ffmpeg,
}
