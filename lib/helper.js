// @ts-check
import yargs from 'yargs'
import os from 'os'
import path from 'path'
import {
	fileURLToPath,
	pathToFileURL
} from 'url'
import {
	createRequire
} from 'module'
import fs from 'fs'
import Stream, {
	Readable
} from 'stream'

/**
 * @param {ImportMeta | string} pathURL
 * @param {boolean?} rmPrefix
 */
var __filename = function filename(pathURL = import.meta, rmPrefix = os.platform() !== 'win32') {
	var filePath
	if (typeof pathURL === 'string') filePath = pathURL
	else if (pathURL && typeof pathURL === 'object' && 'url' in pathURL) filePath = pathURL.url
	else filePath = String(pathURL)
	return rmPrefix ?
		/file:\/\/\//.test(filePath) ?
		fileURLToPath(filePath) :
		filePath : /file:\/\/\//.test(filePath) ?
		filePath : pathToFileURL(filePath).href
}

/** @param {ImportMeta | string} pathURL */
var __dirname = function dirname(pathURL) {
	var dir = __filename(pathURL, true)
	var regex = /\/$/
	return regex.test(dir) ?
		dir : fs.existsSync(dir) &&
		fs.statSync(dir).isDirectory() ?
		dir.replace(regex, '') :
		path.dirname(dir)
}

/** @param {ImportMeta | string} dir */
var __require = function require(dir = import.meta) {
	var filePath
	if (typeof dir === 'string') filePath = dir
	else if (dir && typeof dir === 'object' && 'url' in dir) filePath = dir.url
	else filePath = String(dir)
	return createRequire(filePath)
}

/** @param {string} file */
var checkFileExists = (file) => fs.promises.access(file, fs.constants.F_OK).then(() => true).catch(() => false)

/**
 * Build API URL dari global.APIs & global.APIKeys
 * @type {(name: string, path?: string, query?: { [Key: string]: any }, apikeyqueryname?: string) => string}
 */
var API = (name, path = '/', query = {}, apikeyqueryname) => {
	if (!global.APIs) global.APIs = {}
	if (!global.APIKeys) global.APIKeys = {}

	var base = name in global.APIs ? global.APIs[name] : name
	var params = {
		...query,
		...(apikeyqueryname ? {
			[apikeyqueryname]: global.APIKeys[base] || ''
		} : {})
	}
	// ✅ Hilangkan parameter yang undefined / string 'undefined'
	for (var key of Object.keys(params)) {
		if (params[key] === undefined || params[key] === 'undefined' || params[key] === null) {
			delete params[key]
		}
	}
	var qs = Object.keys(params).length
		? '?' + new URLSearchParams(Object.entries(params).reduce((acc, [k, v]) => {
			acc[k] = String(v)
			return acc
		}, {})).toString()
		: ''
	return base + path + qs
}

/** @type {ReturnType<yargs.Argv['parse']>} */
var opts = yargs(process.argv.slice(2)).exitProcess(false).parse()

// ✅ Regex prefix yang benar: escape karakter khusus di dalam char class
var defaultPrefixChars = '‎/!#$%+£¢€¥^°=¶∆×÷π√✓©®:;?&.\\'
var prefixChars = typeof opts['prefix'] === 'string' && opts['prefix'].length
	? opts['prefix']
	: defaultPrefixChars
// Escape semua karakter yang punya arti di dalam character class
var escapedPrefix = prefixChars.replace(/[|\\{}()[\]^$+*?.\-\^]/g, '\\$&')
var prefix = new RegExp('^[' + escapedPrefix + ']')

/**
 * Simpan Readable stream ke file
 * @param {Readable} stream
 * @param {string} file
 * @returns {Promise<void>}
 */
var saveStreamToFile = (stream, file) => new Promise((resolve, reject) => {
	var settled = false
	var finish = (err) => {
		if (settled) return
		settled = true
		if (err) {
			try { stream.destroy?.() } catch {}
			reject(err)
		} else {
			resolve()
		}
	}

	stream.once('error', (err) => {
		try { writable.destroy() } catch {}
		finish(err)
	})

	var writable = fs.createWriteStream(file)
	writable.once('finish', () => {
		try { writable.destroy() } catch {}
		finish(null)
	})
	writable.once('error', (err) => {
		try { writable.destroy() } catch {}
		finish(err)
	})
	stream.pipe(writable)
})

var kDestroyed = Symbol('kDestroyed')
var kIsReadable = Symbol('kIsReadable')

var isReadableNodeStream = (obj, strict = false) => {
	return !!(
		obj &&
		typeof obj.pipe === 'function' &&
		typeof obj.on === 'function' &&
		(!strict || (typeof obj.pause === 'function' && typeof obj.resume === 'function')) &&
		(!obj._writableState || obj._readableState?.readable !== false) &&
		(!obj._writableState || obj._readableState)
	)
}

var isNodeStream = (obj) => {
	return (
		obj &&
		(
			obj._readableState ||
			obj._writableState ||
			(typeof obj.write === 'function' && typeof obj.on === 'function') ||
			(typeof obj.pipe === 'function' && typeof obj.on === 'function')
		)
	)
}

var isDestroyed = (stream) => {
	if (!isNodeStream(stream)) return null
	var wState = stream._writableState
	var rState = stream._readableState
	var state = wState || rState
	return !!(stream.destroyed || stream[kDestroyed] || state?.destroyed)
}

var isReadableFinished = (stream, strict) => {
	if (!isReadableNodeStream(stream)) return null
	var rState = stream._readableState
	if (rState?.errored) return false
	if (typeof rState?.endEmitted !== 'boolean') return null
	return !!(
		rState.endEmitted ||
		(strict === false && rState.ended === true && rState.length === 0)
	)
}

var isReadableStream = (stream) => {
	if (typeof Stream.isReadable === 'function') return Stream.isReadable(stream)
	if (stream && stream[kIsReadable] != null) return stream[kIsReadable]
	if (typeof stream?.readable !== 'boolean') return null
	if (isDestroyed(stream)) return false
	return (
		isReadableNodeStream(stream) &&
		!!stream.readable &&
		!isReadableFinished(stream)
	) || stream instanceof fs.ReadStream || stream instanceof Readable
}

/**
 * @param {any} v
 * @returns {boolean}
 */
var nullish = (v) => v === null || v === undefined

export default {
	__filename,
	__dirname,
	__require,
	checkFileExists,
	API,

	saveStreamToFile,
	isReadableStream,

	opts,
	prefix,
	nullish,
	isDestroyed,
	isReadableFinished
}

export {
	__filename,
	__dirname,
	__require,
	checkFileExists,
	API,
	saveStreamToFile,
	isReadableStream,
	opts,
	prefix,
	nullish,
	isDestroyed,
	isReadableFinished
}
