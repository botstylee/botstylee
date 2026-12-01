var handler = m => m

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiFakeAdmin) return

	// FIX: guard enabler harus admin
	if (chat.antiFakeAdmin_enabledBy) {
		try {
			var meta0 = await this.groupMetadata(m.chat)
			var enabler = meta0.participants.find(p => p.id === chat.antiFakeAdmin_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin) {
				chat.antiFakeAdmin = false
				delete chat.antiFakeAdmin_enabledBy
				return
			}
		} catch (e) { return } // FIX: metadata gagal, jangan eksekusi
	}

	var text = m.text || ''
	if (!text) return

	var fakeAdminPattern = /^(\*?admin\*?|\*?owner\*?|\*?moderator\*?)\s*[:|-]/i
	if (!fakeAdminPattern.test(text)) return

	// FIX: kalau metadata gagal, isAdmin false default, TAPI kalau gagal total → skip
	var meta
	try {
		meta = await this.groupMetadata(m.chat)
	} catch (e) {
		return // FIX: skip kalau tidak bisa cek admin
	}
	var p = meta.participants.find(p => p.id === m.sender)
	var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'

	// FIX: fallback owner cek
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (isAdmin || m.sender === ownerJid) return

	try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

	// FIX: bot admin cek pakai this.user.jid || this.user.id
	var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
	var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
	if (isBotAdmin) {
		try {
			await this.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
		} catch (e) {}
	}

	await this.sendMessage(m.chat, {
		text: `🚨 *FAKE ADMIN TERDETEKSI* 🚨\n\n@${m.sender.split('@')[0]} telah ditendang karena mengaku admin padahal bukan.\n\n_Fitur keamanan oleh Benniismael_`,
		mentions: [m.sender]
	})
}

module.exports = handler
