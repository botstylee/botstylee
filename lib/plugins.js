// inspired from https://github.com/Nurutomo/mahbod/blob/main/src/util/PluginManager.ts

import fs, {
	existsSync,
	watch
} from 'fs'
import {
	join,
	resolve
} from 'path'
import * as os from 'os'
import syntaxerror from 'syntax-error'
import importFile from './import.js'
import Helper from './helper.js'

var __dirname = Helper.__dirname(import.meta)
var rootDirectory = Helper.__dirname(join(__dirname, '../'))
var pluginFolder = Helper.__dirname(join(__dirname, '../plugins'))

// ✅ OK: Regex untuk .js, .cjs, .mjs — tidak terpengaruh Baileys 7.x
var pluginFilter = (filename) => /\.(c|m)?js$/.test(String(filename))

var watcher = {},
	plugins = {},
	pluginFolders = []

/**
 * load files from plugin folder as plugins
 *
 * ✅ OK: File ini tidak mengimpor API Baileys secara langsung.
 *         Tipe `import('./connection.js').Socket['logger']` hanya untuk JSDoc,
 *         tidak mempengaruhi runtime. Selama connection.js sudah diperbaiki,
 *         plugins.js akan berfungsi normal.
 *
 * @param {string} folderPath
 * @param {(filename: string) => boolean} filter
 * @param {{
 *  logger?: import('./connection.js').Socket['logger'];
 *  recursiveRead?: boolean;
 * }} opts
 */
async function loadPluginFiles(
	folderPath = pluginFolder,
	filter = pluginFilter,
	opts = { recursiveRead: false }
) {
	var folder = resolve(folderPath)

	// ✅ Kalau sudah di-watch, cukup return plugins terakhir
	if (folder in watcher) return plugins
	pluginFolders.push(folder)

	var paths
	try {
		paths = await fs.promises.readdir(folderPath)
	} catch (e) {
		opts.logger?.error?.(e, `error while reading folder ${folderPath}`)
		return plugins
	}

	await Promise.all(paths.map(async (path) => {
		var resolved = join(folder, path)
		// trim file:// prefix karena lstat akan throw
		var dirname = Helper.__filename(resolved, true)
		var formatedFilename = formatFilename(resolved)
		try {
			var stats = await fs.promises.lstat(dirname)
			if (!stats.isFile()) {
				if (opts.recursiveRead) await loadPluginFiles(dirname, filter, opts)
				return
			}

			var filename = Helper.__filename(resolved)
			if (!filter(filename)) return

			var module = await importFile(filename)
			if (module) plugins[formatedFilename] = module
		} catch (e) {
			opts.logger?.error?.(e, `error while requiring ${formatedFilename}`)
			delete plugins[formatedFilename]
		}
	}))

	var watching = watch(folder, reload.bind(null, {
		logger: opts.logger,
		folder,
		filter
	}))
	watching.on('close', () => deletePluginFolder(folder, true))
	watcher[folder] = watching

	plugins = sortedPlugins(plugins)
	return plugins
}

/**
 * Hapus folder dari watcher
 * @param {string} folder
 * @param {boolean?} isAlreadyClosed
 */
function deletePluginFolder(folder, isAlreadyClosed = false) {
	var resolved = resolve(folder)
	if (!(resolved in watcher)) return
	if (!isAlreadyClosed) {
		try { watcher[resolved].close() } catch {}
	}
	delete watcher[resolved]
	var index = pluginFolders.indexOf(resolved)
	if (index !== -1) pluginFolders.splice(index, 1)
}

/**
 * reload file untuk memuat perubahan terbaru
 * @param {{
 *  logger?: import('./connection.js').Socket['logger'];
 *  folder?: string;
 *  filter?: (filename: string) => boolean;
 * }} opts
 * @param {*} _ev
 * @param {*} filename
 */
async function reload({
	logger,
	folder = pluginFolder,
	filter = pluginFilter
}, _ev, filename) {
	// ✅ Guard: filename bisa undefined di beberapa platform
	if (!filename || !filter(filename)) return

	// trim file:// prefix karena lstat akan throw
	var file = Helper.__filename(join(folder, filename), true)
	var formatedFilename = formatFilename(file)

	if (formatedFilename in plugins) {
		if (existsSync(file)) logger?.info?.(`updated plugin - '${formatedFilename}'`)
		else {
			logger?.warn?.(`deleted plugin - '${formatedFilename}'`)
			delete plugins[formatedFilename]
			plugins = sortedPlugins(plugins)
			return
		}
	} else {
		logger?.info?.(`new plugin - '${formatedFilename}'`)
	}

	var src
	try {
		src = await fs.promises.readFile(file, 'utf8')
	} catch (e) {
		logger?.error?.(e, `error while reading '${formatedFilename}'`)
		return
	}

	var err = syntaxerror(src, filename, {
		sourceType: 'module',
		allowAwaitOutsideFunction: true
	})
	if (err) {
		logger?.error?.(err, `syntax error while loading '${formatedFilename}'`)
		return
	}

	try {
		var module = await importFile(file)
		if (module) plugins[formatedFilename] = module
	} catch (e) {
		logger?.error?.(e, `error require plugin '${formatedFilename}'`)
		delete plugins[formatedFilename]
	} finally {
		plugins = sortedPlugins(plugins)
	}
}

/**
 * `'/home/games-wabot/plugins/games/tebakgambar.js'` formated to `'plugins/games/tebakgambar.js'`
 * @param {string} filename
 * @returns {string}
 */
function formatFilename(filename) {
	if (typeof filename !== 'string') return String(filename)
	var dir = join(rootDirectory, './')
	if (os.platform() === 'win32') dir = dir.replace(/\\/g, '\\\\')
	// escape karakter regex khusus
	dir = dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
	var regex = new RegExp(`^${dir}`)
	return filename.replace(regex, '')
}

/**
 * Sorted plugins by of their key
 * @param {{ [k: string]: any; }} plugins
 * @returns {{ [k: string]: any; }}
 */
function sortedPlugins(plugins) {
	return Object.fromEntries(Object.entries(plugins).sort(([a], [b]) => a.localeCompare(b)))
}

export {
	pluginFolder,
	pluginFilter,

	plugins,
	watcher,
	pluginFolders,

	loadPluginFiles,
	deletePluginFolder,
	reload
}
