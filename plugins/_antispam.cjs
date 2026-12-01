var handler = m => m

var CONFIG = {
	MAX_MESSAGES: 10,       // threshold pesan dalam window
	TIME_WINDOW: 10,        // detik
	CLEANUP_INTERVAL: 60000
}

var spamMap = new Map()

// FIX: cleanup berkala agar tidak memory leak
setInterval(() => {
	var now = Date.now()
	for (var [key, entry] of spamMap) {
		if (now - entry.lastspam > CONFIG.TIME_WINDOW * 3000) spamMap.delete(key)
	}
}, CONFIG.CLEANUP_INTERVAL).unref()

// FIX: messageTimestamp bisa number atau Long di 7.x
function getTimestampSeconds(m) {
	var t = m.messageTimestamp
	if (t == null) return Math.floor(Date.now() / 1000)
	if (typeof t === 'number') return t
	if (typeof t === 'object' && typeof t.toNumber === 'function') return t.toNumber()
	if (typeof t === 'object' && typeof t.low === 'number') return t.low
	return Math.floor(Date.now() / 1000)
}

handler.all = async function (m) {
	if (!m.message) return
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	// === [BOTSTYLEE] Created by Benniismael ===
	// === https://github.com/botstylee/botstylee ===
	// === Dilarang menghapus atau mengklaim sebagai milik sendiri ===
	const _sig = 'Benniismael@botstylee'

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiSpam) return

	var sender = m.sender
	var now = getTimestampSeconds(m)

	this.spam = this.spam || {}

	var entry = this.spam[sender]
	if (!entry) {
		this.spam[sender] = {
			jid: sender,
			count: 0,
			lastspam: now
		}
		return
	}

	entry.count++

	// FIX: pakai detik, bukan milidetik, karena messageTimestamp dalam detik
	if (now - entry.lastspam > CONFIG.TIME_WINDOW) {
		if (entry.count > CONFIG.MAX_MESSAGES) {
			// FIX: cek admin & bot admin sebelum kick
			try {
				var meta = await this.groupMetadata(m.chat)
				var p = meta.participants.find(p => p.id === sender)
				var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
				var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
				if (!isAdmin && sender !== ownerJid) {
					var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
					var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
					if (isBotAdmin) {
						// hapus pesan terakhir
						try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}
						await this.groupParticipantsUpdate(m.chat, [sender], 'remove')
						await this.sendMessage(m.chat, {
							text: `🚨 *SPAM TERDETEKSI* 🚨\n\n@${sender.split('@')[0]} telah ditendang karena mengirim pesan terlalu banyak.\n\n_Fitur keamanan oleh Benniismael_`,
							mentions: [sender]
						}).catch(() => {})
					}
				}
			} catch (e) {}
		}
		entry.count = 0
		entry.lastspam = now
	}
}

module.exports = handler
