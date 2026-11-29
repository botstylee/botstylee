import fs from 'fs'
import path from 'path'
import store from './store.js'

// ✅ BufferJSON sebagai named export (bukan lewat .default yang rapuh)
import { BufferJSON } from '@whiskeysockets/baileys'

/**
 * Konversi single-file auth (session.data.json) ke multi-file auth (folder sessions/)
 * @param {string} fileSingle
 * @param {string} folderMulti
 * @param {Awaited<ReturnType<import('./store').MultiFileAuthStateStore>>} authState
 */
export default async function single2multi(fileSingle, folderMulti, authState) {
    if (!authState || !authState.state || !authState.state.keys) {
        throw new Error('single2multi: authState tidak valid')
    }

    var authSingleResult
    try {
        authSingleResult = JSON.parse(await fs.promises.readFile(fileSingle, 'utf8'), BufferJSON.reviver)
    } catch (e) {
        throw new Error(`single2multi: gagal baca '${fileSingle}': ${e.message}`)
    }

    var authSingleCreds = authSingleResult.creds || {}
    var authSingleKeys = authSingleResult.keys || {}

    var writeData = (data, file) => {
        return fs.promises.writeFile(path.join(folderMulti, store.fixFileName(file)), JSON.stringify(data, store.JSONreplacer))
    }

    var getKeyByValue = (obj, value) => {
        var found = Object.keys(obj).find(key => obj[key] === value)
        return found || value
    }

    var keys = Object.fromEntries(
        Object.entries(authSingleKeys)
            .map(([key, value]) => {
                if (!value) return null
                var mapped = getKeyByValue(store.KEY_MAP, key)
                if (!mapped) return null
                return [mapped, value]
            })
            .filter(Boolean)
    )

    await Promise.all([
        writeData(authSingleCreds, 'creds.json'),
        authState.state.keys.set(keys),
    ])
}
