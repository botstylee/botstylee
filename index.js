console.log('Starting...')

import { join, dirname } from 'path'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'
import cluster from 'cluster'
import { watchFile, unwatchFile } from 'fs'
import cfonts from 'cfonts'
import { createInterface } from 'readline'
import yargs from 'yargs'

var __dirname = dirname(fileURLToPath(import.meta.url))
console.log({ import: import.meta.url, path: fileURLToPath(import.meta.url) })

var require = createRequire(__dirname)
var { name, author } = require(join(__dirname, './package.json'))
var { say } = cfonts

// readline untuk input dari terminal
var rl = createInterface(process.stdin, process.stdout)

say(`BOTSTYLEE`, {
	font: 'shade',
	align: 'center',
	gradient: ['#12c2e9', '#c471ed'],
	transitionGradient: true,
	letterSpacing: 3
})
say(`'BOTSTYLEE' Coded By BENNIISMAEL`, {
	font: 'console',
	align: 'center',
	gradient: ['#DCE35B', '#45B649'],
	transitionGradient: true
})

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

	// cluster.setupPrimary menggantikan setupMaster di Node 16+
	;(cluster.setupPrimary || cluster.setupMaster)({
		exec: args[0],
		args: args.slice(1)
	})

	var p = cluster.fork()

	p.on('message', data => {
		console.log('[RECEIVED]', data)
		switch (data) {
			case 'reset':
				p.kill()
				isRunning = false
				start(file)
				break
			case 'uptime':
				p.send(process.uptime())
				break
		}
	})

	p.on('exit', (_, code) => {
		isRunning = false
		console.error('Exited with code:', code)
		if (code === 0) return
		watchFile(args[0], () => {
			unwatchFile(args[0])
			start(file)
		})
	})

	var opts = yargs(process.argv.slice(2)).exitProcess(false).parse()
	if (!opts['test']) {
		// process.stdin yang punya listener 'line', bukan rl
		if (!process.stdin.listenerCount('line')) {
			rl.on('line', line => {
				// kirim ke child via send, bukan emit
				if (typeof p.send === 'function') p.send(line.trim())
			})
		}
	}
}

start('main.js')
