var handler = m => m

var CONFIG = {
	MAX_MESSAGES: 5,
	TIME_WINDOW: 4000,
	WARN_DELETE_DELAY: 5000,
	CLEANUP_INTERVAL: 60000
}

var floodMap = new Map()

// FIX: cleanup berkala agar tidak memory leak
setInterval(() => {
	var now = Date.now()
	for (var [key, entry] of floodMap) {
		if (now - entry.first > CONFIG.TIME_WINDOW * 3) floodMap.delete(key)
	}
}, CONFIG.CLEANUP_INTERVAL).unref()

handler.all = async function (m) {
	if (m.isBaileys || !m.message || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiFlood) return

	var sender = m.sender
	var key = `${m.chat}:${sender}`
	var now = Date.now()

	var meta
	try {
		meta = await this.groupMetadata(m.chat)
	} catch (e) {
		return // FIX: skip kalau tidak bisa cek admin
	}
	var p = meta.participants.find(p => p.id === sender)
	var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (isAdmin || sender === ownerJid) return

	// FIX: cek bot admin sebelum kirim warning
	var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
	var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'

	var entry = floodMap.get(key)
	if (!entry || now - entry.first > CONFIG.TIME_WINDOW) {
		entry = { count: 0, first: now, warned: false }
	}
	entry.count++
	floodMap.set(key, entry)

	if (entry.count > CONFIG.MAX_MESSAGES) {
		try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

		if (!entry.warned) {
			entry.warned = true
			var warnText = isBotAdmin
				? `⚠️ *PERINGATAN SPAM* ⚠️\n\n@${sender.split('@')[0]}, kamu terdeteksi mengirim pesan terlalu cepat.\n\nPesanmu telah dihapus. Jika terus berlanjut, *admin akan menendangmu* dari grup ini.`
				: `⚠️ *PERINGATAN SPAM* ⚠️\n\n@${sender.split('@')[0]}, kamu terdeteksi mengirim pesan terlalu cepat.\n\nPesanmu telah dihapus.`
			var warnMsg = await this.sendMessage(m.chat, {
				text: warnText + '\n\n_Fitur keamanan oleh Benniismael_',
				mentions: [sender]
			}).catch(() => null)
			if (warnMsg) {
				setTimeout(async () => {
					try { await this.sendMessage(m.chat, { delete: warnMsg.key }) } catch (e) {}
				}, CONFIG.WARN_DELETE_DELAY)
			}
		}
		// FIX: reset count saja, jangan hapus entry (biar entry.warned tetap)
		entry.count = 0
		entry.first = now
	}
}

module.exports = handler
