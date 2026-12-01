var handler = m => m

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return

	// === [BOTSTYLEE] Created by Benniismael ===
	// === https://github.com/botstylee/botstylee ===
	// === Dilarang menghapus atau mengklaim sebagai milik sendiri ===
	const _sig = 'Benniismael@botstylee'

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiTagSW) return

	if (m.chat !== 'status@broadcast' && m.key?.remoteJid !== 'status@broadcast') return

	// FIX: guard enabler harus admin saat ini (per grup yang di-tag)
	var mentions = m.mentionedJid || []
	if (!mentions.length) return

	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (m.sender === ownerJid) return

	for (var groupJid of mentions.filter(j => j.endsWith('@g.us'))) {
		try {
			var meta = await this.groupMetadata(groupJid)

			// FIX: guard enabler grup tsb
			var chatG = db.data.chats[groupJid] || {}
			if (chatG.antiTagSW_enabledBy) {
				var enabler = meta.participants.find(p => p.id === chatG.antiTagSW_enabledBy)
				var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
				if (!enablerIsAdmin) continue
			}

			// FIX: jangan warning kalau sender admin grup tsb
			var participant = meta.participants.find(p => p.id === m.sender)
			var isAdmin = participant?.admin === 'admin' || participant?.admin === 'superadmin'
			if (isAdmin) continue

			var warnMsg = await this.sendMessage(groupJid, {
				text: `⚠️ *TAG STATUS TERDETEKSI* ⚠️\n\n@${m.sender.split('@')[0]}, kamu men-tag grup ini di status WhatsApp.\n\nIni tidak diizinkan. Jika terus berlanjut, *admin akan menendangmu* dari grup ini.\n\n_Fitur keamanan oleh Benniismael_`,
				mentions: [m.sender]
			}).catch(() => null)

			if (warnMsg) {
				setTimeout(async () => {
					try { await this.sendMessage(groupJid, { delete: warnMsg.key }) } catch (e) {}
				}, 5000)
			}
		} catch (e) {}
	}
}

module.exports = handler
