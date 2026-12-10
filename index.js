console.log('Starting...')

import {
	join,
	dirname
} from 'path'
import {
	createRequire
} from 'module'
import {
	fileURLToPath
} from 'url'
import {
	setupPrimary,
	fork
} from 'cluster'
import {
	watchFile,
	unwatchFile
} from 'fs'
import cfonts from 'cfonts'
import {
	createInterface
} from 'readline'
import yargs from 'yargs'

var __dirname = dirname(fileURLToPath(import.meta.url))
var require = createRequire(__dirname)
var {
	name,
	author
} = require(join(__dirname, './package.json'))

var {
	say
} = cfonts
var rl = createInterface(process.stdin, process.stdout)

say(`BOTSTYLEE`, {
	font: 'shade',
	align: 'center',
	gradient: ['#12c2e9', '#c471ed'],
	transitionGradient: true,
	letterSpacing: 3,
})
say(`'BOTSTYLEE' Coded By BENNIISMAEL`, {
	font: 'console',
	align: 'center',
	gradient: ['#DCE35B', '#45B649'],
	transitionGradient: true,
})

// Restart otomatis saat crash (exit code bukan 0)?
// false = restart hanya saat file main.js berubah (perilaku asli)
// true  = restart langsung setelah delay — hati-hati loop crash kalau errornya permanen
var AUTO_RESTART = false
var RESTART_DELAY = 2000

var isRunning = false

/**
 * Start a js file
 * @param {String} file `path/to/file`
 */
function start(file) {
	if (isRunning) return
	isRunning = true
	var args = [join(__dirname, file), ...process.argv.slice(2)]
	say([process.argv[0], ...args].join(' '), {
		font: 'console',
		align: 'center',
		gradient: ['red', 'magenta']
	})
	setupPrimary({
		exec: args[0],
		args: args.slice(1),
	})
	var p = fork()
	p.on('message', data => {
		console.log('[RECEIVED]', data)
		switch (data) {
			case 'reset':
				// Lepas listener exit DULU sebelum kill — kalau tidak, exit dari
				// proses lama menimpa state proses baru (bisa fork ganda)
				p.removeAllListeners('exit')
				p.kill()
				isRunning = false
				start(file)
				break
			case 'uptime':
				p.send(process.uptime())
				break
		}
	})
	// Argumen 'exit': (code, signal) — sebelumnya tertukar, jadi exit code
	// tidak pernah terbaca dengan benar
	p.on('exit', (code, signal) => {
		isRunning = false
		console.error(`Exited with code: ${code} signal: ${signal || '-'}`)
		if (code === 0) return
		if (AUTO_RESTART) {
			setTimeout(() => start(file), RESTART_DELAY)
			return
		}
		watchFile(args[0], () => {
			unwatchFile(args[0])
			start(file)
		})
	})

	var opts = yargs(process.argv.slice(2)).exitProcess(false).parse()
	if (!opts['test'])
		if (!rl.listenerCount()) rl.on('line', line => {
			p.emit('message', line.trim())
		})
}

start('main.js')
