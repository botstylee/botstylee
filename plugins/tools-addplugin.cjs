var fs = require('fs')
var path = require('path')
var syntaxerror = require('syntax-error')
var Helper = require('../lib/helper.js').default || require('../lib/helper.js')

var PLUGIN_DIR = path.join(process.cwd(), 'plugins')

// Session: nyimpan state "menunggu kode" per owner
// key = sender JID, value = { filename, chatJid, timeout }
var pendingSessions = new Map()

// Bersihkan session yang timeout (> 5 menit)
setInterval(() => {
	var now = Date.now()
	for (var [jid, sess] of pendingSessions) {
		if (now - sess.createdAt > 5 * 60 * 1000) {
			pendingSessions.delete(jid)
		}
	}
}, 60 * 1000).unref()

function sanitizeFilename(name) {
	name = (name || '').trim()
	// Hanya boleh: huruf, angka, underscore, dash, titik, dan harus .cjs / .js
	if (!/^[a-zA-Z0-9_\-.]+\.(cjs|js)$/.test(name)) return null
	// Cegah path traversal
	if (name.includes('..') || name.includes('/') || name.includes('\\')) return null
	return name
}

function validateSyntax(code, filename) {
	var err = syntaxerror(code, filename, {
		sourceType: 'module',
		allowAwaitOutsideFunction: true
	})
	return err || null
}

async function savePlugin(conn, m, filename, code) {
	var filepath = path.join(PLUGIN_DIR, filename)

	// Backup kalau sudah ada
	if (fs.existsSync(filepath)) {
		var backup = filepath + '.bak-' + Date.now()
		try { fs.copyFileSync(filepath, backup) } catch (e) {}
	}

	// Tulis file baru
	fs.writeFileSync(filepath, code, 'utf8')

	// Reload plugin
	try {
		var pluginsMod = await import('../lib/plugins.js')
		if (pluginsMod.reload) {
			await pluginsMod.reload({
				logger: conn.logger,
				pluginFolder: PLUGIN_DIR,
				pluginFilter: filename => /\.(m|c)?js$/.test(filename)
			}, null, filename)
		}
	} catch (e) {
		console.error('[addplugin] Gagal reload:', e)
	}

	return filepath
}

var handler = async (m, { conn, usedPrefix, command, args, isOwner, isROwner }) => {
	// Hanya owner
	if (!isOwner && !isROwner) {
		return conn.reply(m.chat, '❌ Command ini hanya untuk *owner bot*.', m)
	}

	var sub = (command || '').toLowerCase()

	// === .addplugin <nama.cjs> ===
	if (sub === 'addplugin') {
		var filename = sanitizeFilename(args[0])
		if (!filename) {
			return conn.reply(m.chat,
				`❌ Nama file tidak valid.\n\n` +
				`Format: *${usedPrefix}addplugin nama.cjs*\n` +
				`Contoh: *${usedPrefix}addplugin sticker.cjs*\n\n` +
				`Aturan:\n` +
				`• Harus berakhiran .cjs atau .js\n` +
				`• Hanya huruf, angka, _ , - , titik\n` +
				`• Tidak boleh ada / atau \\`,
				m)
		}

		// Simpan session
		pendingSessions.set(m.sender, {
			filename,
			chatJid: m.chat,
			createdAt: Date.now()
		})

		return conn.reply(m.chat,
			`📝 *SIAP TERIMA KODE*\n\n` +
			`File: *${filename}*\n\n` +
			`Sekarang *reply pesan ini* dengan kode plugin lengkap.\n\n` +
			`Atau kirim kode sebagai pesan baru, lalu reply dengan:\n` +
			`*${usedPrefix}saveplugin ${filename}*\n\n` +
			`⏱️ Session berlaku 5 menit.`,
			m)
	}

	// === .saveplugin <nama.cjs> (reply ke pesan kode) ===
	if (sub === 'saveplugin') {
		var filename2 = sanitizeFilename(args[0])
		if (!filename2) {
			return conn.reply(m.chat, '❌ Nama file tidak valid. Contoh: *.saveplugin sticker.cjs*', m)
		}

		if (!m.quoted || !m.quoted.text) {
			return conn.reply(m.chat, '❌ Reply pesan yang berisi kode plugin.', m)
		}

		var code = m.quoted.text
		var err = validateSyntax(code, filename2)
		if (err) {
			return conn.reply(m.chat, `❌ *Syntax Error:*\n\n\`\`\`\n${err.message}\n\`\`\``, m)
		}

		try {
			var filepath = await savePlugin(conn, m, filename2, code)
			// Hapus session kalau ada
			pendingSessions.delete(m.sender)
			return conn.reply(m.chat,
				`✅ *BERHASIL DISIMPAN*\n\n` +
				`📁 File: \`${filename2}\`\n` +
				`📍 Path: \`${filepath}\`\n` +
				`🔄 Plugin sudah di-reload otomatis.\n\n` +
				`Cek log bot kalau ada error saat load.`,
				m)
		} catch (e) {
			console.error('[addplugin] Save error:', e)
			return conn.reply(m.chat, `❌ Gagal menyimpan: ${e.message}`, m)
		}
	}

	// === .canceladdplugin ===
	if (sub === 'canceladdplugin') {
		var had = pendingSessions.delete(m.sender)
		return conn.reply(m.chat, had ? '✅ Session dibatalkan.' : 'ℹ️ Tidak ada session aktif.', m)
	}
}

// === Handler untuk menangkap kode yang di-reply ke session aktif ===
// Ini dijalankan SEBELUM command handler (pakai before)
handler.before = async function (m, { conn, isOwner, isROwner }) {
	if (!isOwner && !isROwner) return false
	if (m.isBaileys || m.fromMe) return false

	var sess = pendingSessions.get(m.sender)
	if (!sess) return false

	// Cek apakah pesan ini reply ke pesan bot yang minta kode
	// (atau pesan apa saja dari owner saat session aktif)
	if (!m.quoted) return false

	// Pastikan quoted-nya dari bot (pesan "SIAP TERIMA KODE")
	var quotedFromBot = m.quoted.fromMe || m.quoted.isBaileys
	if (!quotedFromBot) return false

	// Cek apakah quoted berisi teks "SIAP TERIMA KODE"
	var quotedText = m.quoted.text || ''
	if (!/SIAP TERIMA KODE/i.test(quotedText)) return false

	var code = m.text
	if (!code || typeof code !== 'string') return false

	// Validasi syntax
	var err = validateSyntax(code, sess.filename)
	if (err) {
		await conn.reply(m.chat, `❌ *Syntax Error:*\n\n\`\`\`\n${err.message}\n\`\`\`\n\nCoba kirim ulang kode yang benar.`, m)
		return true
	}

	try {
		var filepath = await savePlugin(conn, m, sess.filename, code)
		pendingSessions.delete(m.sender)
		await conn.reply(m.chat,
			`✅ *BERHASIL DISIMPAN*\n\n` +
			`📁 File: \`${sess.filename}\`\n` +
			`📍 Path: \`${filepath}\`\n` +
			`🔄 Plugin sudah di-reload otomatis.\n\n` +
			`Cek log bot kalau ada error saat load.`,
			m)
	} catch (e) {
		console.error('[addplugin] Save error:', e)
		await conn.reply(m.chat, `❌ Gagal menyimpan: ${e.message}`, m)
	}

	return true // stop proses selanjutnya
}

handler.help = ['addplugin <nama.cjs>', 'saveplugin <nama.cjs> (reply)', 'canceladdplugin']
handler.tags = ['owner', 'tools']
handler.command = /^(addplugin|saveplugin|canceladdplugin)$/i
handler.owner = true
handler.rowner = true

module.exports = handler
