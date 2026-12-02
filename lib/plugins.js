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
// FIX: regex filter yang benar — .js, .mjs, .cjs
var pluginFilter = filename => /\.(m|c)?js$/.test(filename)

var watcher = {},
	plugins = {},
	pluginFolders = []

/**
 * load files from plugin folder as plugins
 * @param {string} pluginFolder
 * @param {(filename: string) => boolean} pluginFilter
 * @param {{
 *  logger: import('./connection.js').Socket['logger'];
 *  recursiveRead: boolean;
 * }} opts
 */
async function loadPluginFiles(
	pluginFolder = pluginFolder,
	pluginFilter = pluginFilter,
	opts = { recursiveRead: false }) {

	var folder = resolve(pluginFolder)
	if (folder in watcher) return
	pluginFolders.push(folder)

	var paths = await fs.promises.readdir(pluginFolder)
	await Promise.all(paths.map(async path => {
		var resolved = join(folder, path)
		var dirname = Helper.__filename(resolved, true)
		var formatedFilename = formatFilename(resolved)
		try {
			var stats = await fs.promises.lstat(dirname)
			if (!stats.isFile()) {
				if (opts.recursiveRead) await loadPluginFiles(dirname, pluginFilter, opts)
				return
			}
			var filename = Helper.__filename(resolved)
			var isValidFile = pluginFilter(filename)
			if (!isValidFile) return
			var module = await importFile(filename)
			if (module) plugins[formatedFilename] = module
		} catch (e) {
			opts.logger?.error(e, `error while requiring ${formatedFilename}`)
			delete plugins[formatedFilename]
		}
	}))

	var watching = watch(folder, reload.bind(null, {
		logger: opts.logger,
		pluginFolder,
		pluginFilter
	}))
	watching.on('close', () => deletePluginFolder(folder, true))
	watcher[folder] = watching

	plugins = sortedPlugins(plugins)
	return plugins
}

/**
 * @param {string} folder
 * @param {boolean?} isAlreadyClosed
 */
function deletePluginFolder(folder, isAlreadyClosed = false) {
	var resolved = resolve(folder)
	if (!(resolved in watcher)) return
	if (!isAlreadyClosed && watcher[resolved]) {
		try { watcher[resolved].close() } catch {}
	}
	delete watcher[resolved]
	var idx = pluginFolders.indexOf(resolved)
	if (idx > -1) pluginFolders.splice(idx, 1)
}

/**
 * @param {{ logger?: any, pluginFolder?: string, pluginFilter?: (filename: string) => boolean }} opts
 * @param {*} _ev
 * @param {*} filename
 */
async function reload({
	logger,
	pluginFolder = pluginFolder,
	pluginFilter = pluginFilter
}, _ev, filename) {
	if (!pluginFilter(filename)) return
	var file = Helper.__filename(join(pluginFolder, filename), true)
	var formatedFilename = formatFilename(file)

	if (formatedFilename in plugins) {
		if (existsSync(file)) logger?.info(`updated plugin - '${formatedFilename}'`)
		else {
			logger?.warn(`deleted plugin - '${formatedFilename}'`)
			delete plugins[formatedFilename]
			return
		}
	} else logger?.info(`new plugin - '${formatedFilename}'`)

	if (!existsSync(file)) return

	var src = await fs.promises.readFile(file)
	var err = syntaxerror(src, filename, {
		sourceType: 'module',
		allowAwaitOutsideFunction: true
	})
	if (err) {
		logger?.error(err, `syntax error while loading '${formatedFilename}'`)
	} else {
		try {
			var module = await importFile(file)
			if (module) plugins[formatedFilename] = module
		} catch (e) {
			logger?.error(e, `error require plugin '${formatedFilename}'`)
			delete plugins[formatedFilename]
		} finally {
			plugins = sortedPlugins(plugins)
		}
	}
}

/**
 * @param {string} filename
 * @returns {string}
 */
function formatFilename(filename) {
	var dir = join(rootDirectory, './')
	if (os.platform() === 'win32') dir = dir.replace(/\\/g, '\\\\')
	var regex = new RegExp(`^${dir}`)
	return filename.replace(regex, '')
}

/**
 * @param {{ [k: string]: any }} plugins
 * @returns {{ [k: string]: any }}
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
