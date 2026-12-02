var handler = m => m

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiFakeAdmin) return

	// Guard: enabler harus admin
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
		} catch (e) { return }
	}

	var text = m.text || ''
	if (!text) return

	// FIX: pattern lebih ketat — tangkap "admin", "owner", "moderator", "superadmin", "founder"
	var fakeAdminPattern = /^(\*?admin\*?|\*?owner\*?|\*?moderator\*?|\*?superadmin\*?|\*?founder\*?)\s*[:|\-–—]/i
	if (!fakeAdminPattern.test(text)) return

	var meta
	try {
		meta = await this.groupMetadata(m.chat)
	} catch (e) { return }

	var p = meta.participants.find(p => p.id === m.sender)
	var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (isAdmin || m.sender === ownerJid) return

	var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
	var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'

	// Hapus pesan
	try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

	// Kick kalau bot admin
	var kicked = false
	if (isBotAdmin) {
		try {
			await this.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
			kicked = true
		} catch (e) {}
	}

	await this.sendMessage(m.chat, {
		text: `🚨 *FAKE ADMIN TERDETEKSI* 🚨\n\n@${m.sender.split('@')[0]} ${kicked ? 'telah ditendang' : 'terdeteksi'} karena mengaku admin padahal bukan.\n\n_Fitur keamanan oleh Benniismael_`,
		mentions: [m.sender]
	})
}

module.exports = handler
