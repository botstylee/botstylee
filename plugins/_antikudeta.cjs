var handler = m => m

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	// === [BOTSTYLEE] Created by Benniismael ===
	// === https://github.com/botstylee/botstylee ===
	// === Dilarang menghapus atau mengklaim sebagai milik sendiri ===
	const _sig = 'Benniismael@botstylee'

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiKudeta) return

	if (m.messageStubType !== 28 && m.messageStubType !== 29) return

	var meta
	try {
		meta = await this.groupMetadata(m.chat)
	} catch (e) { return }

	// FIX: guard enabler harus admin saat ini
	if (chat.antiKudeta_enabledBy) {
		var enabler = meta.participants.find(p => p.id === chat.antiKudeta_enabledBy)
		var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
		var ownerJid0 = (global.nomorown || '') + '@s.whatsapp.net'
		if (!enablerIsAdmin && m.sender !== ownerJid0) {
			chat.antiKudeta = false
			delete chat.antiKudeta_enabledBy
			return
		}
	}

	var actor = m.sender
	var p = meta.participants.find(p => p.id === actor)
	var actorIsAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
	var isOwner = meta.owner === actor || meta.subjectOwner === actor
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (actorIsAdmin || isOwner || actor === ownerJid) return

	console.log(`[antikudeta] 🚨 KUDETA oleh ${actor}`)
	try {
		var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
		var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
		if (isBotAdmin) {
			await this.groupParticipantsUpdate(m.chat, [actor], 'remove')
		}
	} catch (e) {}

	await this.sendMessage(m.chat, {
		text: `🚨 *KUDETA TERDETEKSI* 🚨\n\n@${actor.split('@')[0]} telah ditendang karena mengubah struktur admin tanpa izin!\n\n_Fitur keamanan oleh Benniismael_`,
		mentions: [actor]
	})
}

module.exports = handler
