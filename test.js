import fs from 'fs'
import path, { dirname } from 'path'
import assert from 'assert'
import syntaxError from 'syntax-error'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'

var __filename = fileURLToPath(import.meta.url)
var __dirname = dirname(__filename)
var require = createRequire(__dirname)

var folders = ['.', ...Object.keys(require(path.join(__dirname, './package.json')).directories)]
var files = []

for (var folder of folders) {
    var fullPath = path.resolve(__dirname, folder)
    if (!fs.existsSync(fullPath)) {
        console.warn('Skipping missing folder:', folder)
        continue
    }
    if (!fs.statSync(fullPath).isDirectory()) {
        console.warn('Skipping non-directory:', folder)
        continue
    }
    var entries = fs.readdirSync(fullPath).filter(v => v.endsWith('.js'))
    for (var file of entries) {
        files.push(path.resolve(fullPath, file))
    }
}

var failed = 0
for (var file of files) {
    if (file === __filename) continue
    console.log('Checking', file)
    try {
        var src = fs.readFileSync(file, 'utf8')
        var error = syntaxError(src, file, {
            sourceType: 'module',
            allowReturnOutsideFunction: true,
            allowAwaitOutsideFunction: true
        })
        if (error) {
            failed++
            console.error(`❌ Syntax error in ${file}:\n${error}`)
        } else {
            console.log('✅ Done', file)
        }
    } catch (e) {
        failed++
        console.error(`❌ Failed to read ${file}:`, e.message)
    }
}

if (failed > 0) {
    console.error(`\n${failed} file(s) failed syntax check`)
    process.exit(1)
} else {
    console.log(`\n✅ All ${files.length} file(s) passed syntax check`)
}
