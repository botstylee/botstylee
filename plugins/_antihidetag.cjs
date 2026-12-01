var handler = m => m

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	// === [BOTSTYLEE] Created by Benniismael ===
	// === https://github.com/botstylee/botstylee ===
	// === Dilarang menghapus atau mengklaim sebagai milik sendiri ===
	const _sig = 'Benniismael@botstylee'

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiHidetag) return

	var meta
	try {
		meta = await this.groupMetadata(m.chat)
	} catch (e) { return }

	// FIX: guard enabler harus admin saat ini
	if (chat.antiHidetag_enabledBy) {
		var enabler = meta.participants.find(p => p.id === chat.antiHidetag_enabledBy)
		var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
		var ownerJid0 = (global.nomorown || '') + '@s.whatsapp.net'
		if (!enablerIsAdmin && m.sender !== ownerJid0) {
			chat.antiHidetag = false
			delete chat.antiHidetag_enabledBy
			return
		}
	}

	var mentions = m.mentionedJid || []
	var text = m.text || ''
	if (!(mentions.length > 10 && !text.includes('@'))) return

	var sender = m.sender
	var p = meta.participants.find(p => p.id === sender)
	var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (isAdmin || sender === ownerJid) return

	try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

	try {
		var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
		var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
		if (isBotAdmin) {
			await this.groupParticipantsUpdate(m.chat, [sender], 'remove')
		}
	} catch (e) {}

	await this.sendMessage(m.chat, {
		text: `🚨 *HIDETAG TERDETEKSI* 🚨\n\n@${sender.split('@')[0]} telah ditendang karena hidetag.\n\n_Fitur keamanan oleh Benniismael_`,
		mentions: [sender]
	})
}

module.exports = handler
