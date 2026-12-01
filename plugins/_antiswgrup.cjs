var handler = m => m

function detectGroupStatus(m) {
	var groups = new Set()
	var isStatus = m.chat === 'status@broadcast' || m.key?.remoteJid === 'status@broadcast'
	if (!isStatus) return []

	var participant = m.key?.participant || m.participant || m.sender
	if (typeof participant === 'string' && participant.endsWith('@g.us')) {
		groups.add(participant)
	}
	if (typeof m.sender === 'string' && m.sender.endsWith('@g.us')) {
		groups.add(m.sender)
	}

	var msg = m.message || {}
	var contentTypes = ['extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']
	for (var k of contentTypes) {
		var content = msg[k]
		if (!content) continue
		var ctx = content.contextInfo
		if (ctx) {
			if (ctx.remoteJid && ctx.remoteJid.endsWith('@g.us')) groups.add(ctx.remoteJid)
			if (ctx.participant && ctx.participant.endsWith('@g.us')) groups.add(ctx.participant)
			if (Array.isArray(ctx.groupMentions)) {
				for (var g of ctx.groupMentions) {
					if (g?.groupJid) groups.add(g.groupJid)
				}
			}
		}
	}
	return [...groups]
}

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return

	var groupSources = detectGroupStatus(m)
	if (!groupSources.length) return

	var msg = m.message || {}
	var contextInfo = msg.extendedTextMessage?.contextInfo || msg.imageMessage?.contextInfo || msg.videoMessage?.contextInfo
	var actor = contextInfo?.participant || m.key?.participant || m.sender

	for (var groupJid of groupSources) {
		if (!groupJid.endsWith('@g.us')) continue

		var chat = db.data.chats[groupJid] || {}
		if (!chat.antiSwGrup) continue

		var meta
		try {
			meta = await this.groupMetadata(groupJid)
		} catch (e) {
			continue
		}

		// Guard: pastikan yang mengaktifkan masih admin
		if (chat.antiSwGrup_enabledBy) {
			var enabler = meta.participants.find(p => p.id === chat.antiSwGrup_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin) {
				chat.antiSwGrup = false
				delete chat.antiSwGrup_enabledBy
				continue
			}
		}

		// Cek apakah bot admin
		var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
		var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'

		if (!isBotAdmin) {
			console.log(`[antiswgrup] Bot bukan admin di ${groupJid}, tidak bisa hapus status.`)
			continue 
		}

		// === HAPUS STATUS (TANPA PANDANG BULU) ===
		var deleted = false
		try {
			await this.sendMessage('status@broadcast', { delete: m.key })
			deleted = true
			console.log(`[antiswgrup] Berhasil hapus status grup di ${groupJid}`)
		} catch (e) {
			try {
				await this.chatModify({ clear: { messages: [{ id: m.key, fromMe: false }] } }, 'status@broadcast')
				deleted = true
				console.log(`[antiswgrup] Berhasil hapus status via chatModify di ${groupJid}`)
			} catch (e2) {
				console.log('[antiswgrup] Gagal hapus status via API:', e2.message)
			}
		}

		// Kirim peringatan ke grup
		if (deleted) {
			await this.sendMessage(groupJid, {
				text: `🚫 *SW GRUP TERDETEKSI* 🚫\n\nStatus grup telah dihapus otomatis karena melanggar aturan grup ini.\n\nMohon untuk tidak mengulanginya.\n\n_Fitur keamanan oleh Benniismael_`
			}).catch(() => {})
		}
	}
}

module.exports = handler
