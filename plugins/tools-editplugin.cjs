var fs = require('fs')
var path = require('path')
var syntaxerror = require('syntax-error')

var PLUGIN_DIR = path.join(process.cwd(), 'plugins')

// Session: nyimpan state "menunggu kode baru" per owner
// key = sender JID, value = { filename, chatJid, createdAt }
var editSessions = new Map()

// Bersihkan session timeout (> 10 menit)
setInterval(() => {
	var now = Date.now()
	for (var [jid, sess] of editSessions) {
		if (now - sess.createdAt > 10 * 60 * 1000) {
			editSessions.delete(jid)
		}
	}
}, 60 * 1000).unref()

function sanitizeFilename(name) {
	name = (name || '').trim()
	if (!/^[a-zA-Z0-9_\-.]+\.(cjs|js)$/.test(name)) return null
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

async function reloadPlugin(conn, filename) {
	try {
		var pluginsMod = await import('../lib/plugins.js')
		if (pluginsMod.reload) {
			await pluginsMod.reload({
				logger: conn.logger,
				pluginFolder: PLUGIN_DIR,
				pluginFilter: f => /\.(m|c)?js$/.test(f)
			}, null, filename)
		}
	} catch (e) {
		console.error('[editplugin] Gagal reload:', e)
	}
}

// Tampilkan potongan kode (max N baris) biar tidak kepanjangan di WA
function truncateCode(code, maxLines = 30) {
	var lines = code.split('\n')
	if (lines.length <= maxLines) return code
	return lines.slice(0, maxLines).join('\n') + `\n\n... (${lines.length - maxLines} baris lagi)`
}

var handler = async (m, { conn, usedPrefix, command, args, isOwner, isROwner }) => {
	if (!isOwner && !isROwner) {
		return conn.reply(m.chat, '❌ Command ini hanya untuk *owner bot*.', m)
	}

	var sub = (command || '').toLowerCase()

	// === .editplugin <nama.cjs> ===
	if (sub === 'editplugin') {
		var filename = sanitizeFilename(args[0])
		if (!filename) {
			return conn.reply(m.chat,
				`❌ Nama file tidak valid.\n\n` +
				`Format: *${usedPrefix}editplugin nama.cjs*\n` +
				`Contoh: *${usedPrefix}editplugin sticker.cjs*`,
				m)
		}

		var filepath = path.join(PLUGIN_DIR, filename)
		if (!fs.existsSync(filepath)) {
			return conn.reply(m.chat,
				`❌ File *${filename}* tidak ditemukan di folder plugins/.\n\n` +
				`Kalau mau buat baru, pakai *${usedPrefix}addplugin ${filename}*`,
				m)
		}

		var oldCode = fs.readFileSync(filepath, 'utf8')

		// Simpan session — cuma butuh filename
		editSessions.set(m.sender, {
			filename,
			chatJid: m.chat,
			createdAt: Date.now()
		})

		return conn.reply(m.chat,
			`✏️ *EDIT PLUGIN (ONE-SHOT)*\n\n` +
			`📁 File: *${filename}*\n` +
			`📏 Ukuran lama: ${oldCode.length} karakter (${oldCode.split('\n').length} baris)\n\n` +
			`*Preview kode lama:*\n` +
			'```\n' + truncateCode(oldCode, 10) + '\n```\n\n' +
			`Sekarang *reply pesan ini* dengan kode BARU.\n` +
			`Langsung diganti — tanpa konfirmasi.\n\n` +
			`⏱️ Session berlaku 10 menit.\n` +
			`❌ Batalkan dengan *${usedPrefix}canceledit*`,
			m)
	}

	// === .canceledit ===
	if (sub === 'canceledit') {
		var had = editSessions.delete(m.sender)
		return conn.reply(m.chat, had ? '✅ Session edit dibatalkan.' : 'ℹ️ Tidak ada session edit aktif.', m)
	}

	// === .viewplugin <nama.cjs> ===
	if (sub === 'viewplugin') {
		var filename4 = sanitizeFilename(args[0])
		if (!filename4) {
			return conn.reply(m.chat, '❌ Nama file tidak valid. Contoh: *.viewplugin sticker.cjs*', m)
		}
		var filepath4 = path.join(PLUGIN_DIR, filename4)
		if (!fs.existsSync(filepath4)) {
			return conn.reply(m.chat, `❌ File *${filename4}* tidak ditemukan.`, m)
		}
		var code = fs.readFileSync(filepath4, 'utf8')
		if (code.length > 4000) {
			return conn.reply(m.chat,
				`📁 *${filename4}*\n📏 ${code.length} karakter (${code.split('\n').length} baris)\n\n` +
				`Terlalu panjang untuk dikirim ke chat. Preview 20 baris pertama:\n\n` +
				'```\n' + truncateCode(code, 20) + '\n```',
				m)
		}
		return conn.reply(m.chat, '```\n' + code + '\n```', m)
	}
}

// === Tangkap kode baru yang di-reply ke pesan bot "EDIT PLUGIN (ONE-SHOT)" ===
handler.before = async function (m, { conn, usedPrefix, isOwner, isROwner }) {
	if (!isOwner && !isROwner) return false
	if (m.isBaileys || m.fromMe) return false

	var sess = editSessions.get(m.sender)
	if (!sess) return false
	if (!m.quoted) return false

	// Pastikan quoted dari bot & berisi "EDIT PLUGIN (ONE-SHOT)"
	var quotedFromBot = m.quoted.fromMe || m.quoted.isBaileys
	if (!quotedFromBot) return false
	var quotedText = m.quoted.text || ''
	if (!/EDIT PLUGIN \(ONE-SHOT\)/i.test(quotedText)) return false

	var newCode = m.text
	if (!newCode || typeof newCode !== 'string') return false

	// Cek syntax dulu
	var err = validateSyntax(newCode, sess.filename)
	if (err) {
		await conn.reply(m.chat, `❌ *Syntax Error:*\n\n\`\`\`\n${err.message}\n\`\`\`\n\nCoba kirim ulang kode yang benar.`, m)
		return true
	}

	// Langsung backup + tulis + reload
	var filepath = path.join(PLUGIN_DIR, sess.filename)
	var backupPath = filepath + '.bak-' + Date.now()

	try {
		fs.copyFileSync(filepath, backupPath)
		fs.writeFileSync(filepath, newCode, 'utf8')
		await reloadPlugin(conn, sess.filename)
		editSessions.delete(m.sender)

		await conn.reply(m.chat,
			`✅ *BERHASIL DIUPDATE*\n\n` +
			`📁 File: \`${sess.filename}\`\n` +
			`📏 Ukuran baru: ${newCode.length} karakter (${newCode.split('\n').length} baris)\n` +
			`💾 Backup: \`${path.basename(backupPath)}\`\n` +
			`🔄 Plugin sudah di-reload otomatis.`,
			m)
	} catch (e) {
		console.error('[editplugin] Save error:', e)
		await conn.reply(m.chat, `❌ Gagal menyimpan: ${e.message}`, m)
	}

	return true // stop proses selanjutnya
}

handler.help = ['editplugin <nama.cjs>', 'canceledit', 'viewplugin <nama.cjs>']
handler.tags = ['owner', 'tools']
handler.command = /^(editplugin|canceledit|viewplugin)$/i
handler.owner = true
handler.rowner = true

module.exports = handler
