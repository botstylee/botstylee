import express from 'express'
import path from 'path'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { toBuffer } from 'qrcode'
import fetch from 'node-fetch'
import Helper from './lib/helper.js'

function connect(conn, PORT) {
	var app = global.app = express()
	var server = global.server = createServer(app)
	var _qr = 'invalid'

	// Tangkap QR dari event connection.update (masih ada di 7.x)
	conn.ev.on('connection.update', function appQR({ qr }) {
		if (qr) _qr = qr
	})

	// Route khusus QR di /qr agar tidak menutupi static
	app.get('/qr', async (req, res) => {
		try {
			res.setHeader('content-type', 'image/png')
			res.end(await toBuffer(_qr))
		} catch (e) {
			res.status(500).end(String(e))
		}
	})

	// Static views
	app.use(express.static(path.join(Helper.__dirname(import.meta.url), 'views')))

	var io = new Server(server)
	io.on('connection', socket => {
		var { unpipeEmit } = pipeEmit(conn, socket, 'conn-')
		socket.once('disconnect', unpipeEmit)
	})

	server.listen(PORT, () => {
		console.log('App listened on port', PORT)
		if (opts['keepalive']) keepAlive()
	})
}

/**
 * Forward event dari conn.ev ke socket
 * Di Baileys 7.x, conn.ev bukan EventEmitter biasa tapi punya method .on/.off/.emit
 */
function pipeEmit(event, event2, prefix = '') {
	// Simpan referensi on dan emit asli
	var oldEmit = event.emit.bind(event)

	// Override emit sementara
	event.emit = function (eventName, ...args) {
		oldEmit(eventName, ...args)
		try {
			event2.emit(prefix + eventName, ...args)
		} catch (e) {
			console.error('[pipeEmit]', e)
		}
	}

	return {
		unpipeEmit() {
			// Kembalikan emit asli
			event.emit = oldEmit
		}
	}
}

function keepAlive() {
	var url = `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`
	if (/(\/\/|\.)undefined\./.test(url)) return
	setInterval(() => {
		fetch(url).catch(console.error)
	}, 5 * 1000 * 60)
}

export default connect
