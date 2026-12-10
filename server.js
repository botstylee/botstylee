import express from 'express'
import path from 'path'
import {
	createServer
} from 'http'
import {
	Server
} from 'socket.io'
import {
	toBuffer
} from 'qrcode'
import fetch from 'node-fetch'
import Helper from './lib/helper.js'

function connect(conn, PORT) {
	var app = global.app = express()
	var server = global.server = createServer(app)
	var _qr = null
	var _status = 'close' // 'open' | 'connecting' | 'close'

	conn.ev.on('connection.update', function appQR(update) {
		var {
			qr,
			connection
		} = update
		if (qr) _qr = qr
		if (connection) {
			_status = connection
			// Sudah tersambung → QR lama tidak berlaku lagi
			if (connection === 'open') _qr = null
		}
	})

	// PERBAIKAN URUTAN: static harus didaftarkan DULU.
	// Versi lama: app.use(QR) ditaruh sebelum express.static, sehingga SEMUA
	// request (termasuk /index.html) tertelan handler QR dan folder views
	// tidak pernah tersaji — static menjadi dead code.
	app.use(express.static(path.join(Helper.__dirname(
		import.meta.url), 'views')))

	// QR sebagai gambar PNG — hanya di route /qr
	app.get('/qr', async (req, res) => {
		try {
			if (!_qr) {
				res.setHeader('content-type', 'text/plain; charset=utf-8')
				res.end(_status === 'open' ?
					'Bot sudah tersambung ke WhatsApp — tidak ada QR.' :
					'QR belum tersedia, tunggu sebentar lalu refresh.')
				return
			}
			res.setHeader('content-type', 'image/png')
			res.end(await toBuffer(_qr))
		} catch (e) {
			console.error('[server] /qr error:', e)
			if (!res.headersSent) res.status(500)
			res.end('gagal membuat QR')
		}
	})

	// Endpoint status sederhana untuk monitoring
	app.get('/status', (req, res) => {
		res.json({
			connection: _status,
			qrAvailable: !!_qr,
			uptime: process.uptime()
		})
	})

	var io = new Server(server)
	io.on('connection', socket => {
		var {
			unpipeEmit
		} = pipeEmit(conn, socket, 'conn-')
		socket.once('disconnect', unpipeEmit)
	})

	server.listen(PORT, () => {
		console.log('App listened on port', PORT)
		if (opts['keepalive']) keepAlive()
	})
}

function pipeEmit(event, event2, prefix = '') {
	var old = event.emit
	// PERBAIKAN CRASH: versi lama memanggil `old.emit(...)` — padahal `old`
	// adalah FUNCTION emit-nya, bukan emitter, jadi `old.emit` undefined.
	// Akibatnya TypeError di event pertama setelah ada client socket.io
	// tersambung → bot crash. Sekarang call dengan this yang benar.
	event.emit = function(name, ...args) {
		old.call(this, name, ...args)
		event2.emit(prefix + name, ...args)
	}
	return {
		unpipeEmit() {
			event.emit = old
		}
	}
}

function keepAlive() {
	// Hanya jalan di Replit lama yang masih menyediakan env ini
	var slug = process.env.REPL_SLUG
	var owner = process.env.REPL_OWNER
	if (!slug || !owner) return
	var url = `https://${slug}.${owner}.repl.co`
	setInterval(() => {
		fetch(url).catch(console.error)
	}, 5 * 1000 * 60)
}

export default connect
