console.log('Starting...')

import { join, dirname } from 'path'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'
import { setupMaster, fork } from 'cluster'
import { watchFile, unwatchFile } from 'fs'
import cfonts from 'cfonts'
import { createInterface } from 'readline'
import yargs from 'yargs'

var __dirname = dirname(fileURLToPath(import.meta.url))
var require = createRequire(__dirname)
var pkg = require(join(__dirname, './package.json'))
var { say } = cfonts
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

var isRunning = false

function start(file) {
    if (isRunning) return
    isRunning = true
    var args = [join(__dirname, file), ...process.argv.slice(2)]
    say([process.argv[0], ...args].join(' '), {
        font: 'console', align: 'center', gradient: ['red', 'magenta']
    })
    setupMaster({ exec: args[0], args: args.slice(1) })
    var p = fork()
    p.on('message', data => {
        console.log('[RECEIVED]', data)
        switch (data) {
            case 'reset':
                p.process.kill()
                isRunning = false
                start.apply(this, arguments)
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
        watchFile(args[0], () => { unwatchFile(args[0]); start(file) })
    })
    var opts = new Object(yargs(process.argv.slice(2)).exitProcess(false).parse())
    if (!opts['test'])
        if (!rl.listenerCount()) rl.on('line', line => p.send({ type: 'input', data: line.trim() }))
}

start('main.js')
