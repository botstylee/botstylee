import Helper from './helper.js'
import { promises as fs } from 'fs'
import { tmpdir, platform } from 'os'
import { join } from 'path'

var TIME = 1000 * 60 * 3
var __dirname = Helper.__dirname(import.meta)

export default async function clearTmp() {
    var tmp = [tmpdir(), join(__dirname, '../tmp')]
    var filename = []

    await Promise.allSettled(tmp.map(async (dir) => {
        var files = await fs.readdir(dir).catch(() => [])
        for (var file of files) filename.push(join(dir, file))
    }))

    return await Promise.allSettled(filename.map(async (file) => {
        try {
            var stat = await fs.stat(file)
            if (stat.isFile() && (Date.now() - stat.mtimeMs >= TIME)) {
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
                await fs.unlink(file)
            }
        } catch (e) {}
    }))
}
