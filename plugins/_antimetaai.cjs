var handler = m => m

var META_AI_PREFIX = '1313555'

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	// === [BOTSTYLEE] Created by Benniismael ===
	// === https://github.com/botstylee/botstylee ===
	// === Dilarang menghapus atau mengklaim sebagai milik sendiri ===
	const _sig = 'Benniismael@botstylee'

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiMetaAI) return

	if (m.messageStubType !== 27) return

	var meta
	try {
		meta = await this.groupMetadata(m.chat)
	} catch (e) { return }

	// FIX: guard enabler harus admin saat ini
	if (chat.antiMetaAI_enabledBy) {
		var enabler = meta.participants.find(p => p.id === chat.antiMetaAI_enabledBy)
		var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
		var ownerJid0 = (global.nomorown || '') + '@s.whatsapp.net'
		if (!enablerIsAdmin && m.sender !== ownerJid0) {
			chat.antiMetaAI = false
			delete chat.antiMetaAI_enabledBy
			return
		}
	}

	var newMembers = m.messageStubParameters || []
	var actor = m.sender

	var p = meta.participants.find(p => p.id === actor)
	var actorIsAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (actorIsAdmin || actor === ownerJid) return

	for (var jid of newMembers) {
		if (!jid.startsWith(META_AI_PREFIX)) continue
		console.log(`[antimetaai] 🚨 META AI ADD oleh ${actor}`)
		try {
			var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
			var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
			if (isBotAdmin) {
				await this.groupParticipantsUpdate(m.chat, [jid], 'remove')
				await this.groupParticipantsUpdate(m.chat, [actor], 'remove')
			}
		} catch (e) {}

		await this.sendMessage(m.chat, {
			text: `🚨 *META AI TERDETEKSI* 🚨\n\n@${actor.split('@')[0]} telah ditendang karena menambahkan nomor Meta AI ke grup!\n\n_Fitur keamanan oleh Benniismael_`,
			mentions: [actor]
		})
	}
}

module.exports = handler
