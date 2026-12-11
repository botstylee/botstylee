import fs, { existsSync, watch } from 'fs'
import { join, resolve } from 'path'
import * as os from 'os'
import syntaxerror from 'syntax-error'
import importFile from './import.js'
import Helper from './helper.js'

var __dirname = Helper.__dirname(import.meta)
var rootDirectory = Helper.__dirname(join(__dirname, '../'))
var pluginFolder = Helper.__dirname(join(__dirname, '../plugins'))
var pluginFilter = filename => /\.(mc)?cjs|js$/.test(filename)

var watcher = {}, plugins = {}, pluginFolders = []

async function loadPluginFiles(pluginFolder = pluginFolder, pluginFilter = pluginFilter, opts = { recursiveRead: false }) {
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

    var watching = watch(folder, reload.bind(null, { logger: opts.logger, pluginFolder, pluginFilter }))
    watching.on('close', () => deletePluginFolder(folder, true))
    watcher[folder] = watching
    return plugins = sortedPlugins(plugins)
}

function deletePluginFolder(folder, isAlreadyClosed = false) {
    var resolved = resolve(folder)
    if (!(resolved in watcher)) return
    if (!isAlreadyClosed) watcher[resolved].close()
    delete watcher[resolved]
    pluginFolders.splice(pluginFolders.indexOf(resolved), 1)
}

async function reload({ logger, pluginFolder = pluginFolder, pluginFilter = pluginFilter }, _ev, filename) {
    if (pluginFilter(filename)) {
        var file = Helper.__filename(join(pluginFolder, filename), true)
        var formatedFilename = formatFilename(file)
        if (formatedFilename in plugins) {
            if (existsSync(file)) logger?.info(`updated plugin - '${formatedFilename}'`)
            else { logger?.warn(`deleted plugin - '${formatedFilename}'`); return delete plugins[formatedFilename] }
        } else logger?.info(`new plugin - '${formatedFilename}'`)
        var src = await fs.promises.readFile(file)
        var err = syntaxerror(src, filename, { sourceType: 'module', allowAwaitOutsideFunction: true })
        if (err) logger?.error(err, `syntax error while loading '${formatedFilename}'`)
        else try {
            var module = await importFile(file)
            if (module) plugins[formatedFilename] = module
        } catch (e) {
            logger?.error(e, `error require plugin '${formatedFilename}'`)
            delete plugins[formatedFilename]
        } finally { plugins = sortedPlugins(plugins) }
    }
}

function formatFilename(filename) {
    var dir = join(rootDirectory, './')
    if (os.platform() === 'win32') dir = dir.replace(/\\/g, '\\\\')
    var regex = new RegExp(`^${dir}`)
    return filename.replace(regex, '')
}

function sortedPlugins(plugins) {
    return Object.fromEntries(Object.entries(plugins).sort(([a], [b]) => a.localeCompare(b)))
}

export { pluginFolder, pluginFilter, plugins, watcher, pluginFolders, loadPluginFiles, deletePluginFolder, reload }
