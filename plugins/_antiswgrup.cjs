var handler = m => m

var CONFIG = {
	WARN_DELETE_DELAY: 5000
}

/**
 * Deteksi Status Grup (SW Grup)
 */
function detectGroupStatus(m) {
	var groups = new Set()
	var isStatus = m.chat === 'status@broadcast' || m.key?.remoteJid === 'status@broadcast'
	if (!isStatus) return []

	var participant = m.key?.participant || m.participant || m.sender
	if (typeof participant === 'string' && participant.endsWith('@g.us')) groups.add(participant)

	if (typeof m.sender === 'string' && m.sender.endsWith('@g.us')) groups.add(m.sender)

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
	
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (actor === ownerJid || m.sender === ownerJid) return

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

		if (chat.antiSwGrup_enabledBy) {
			var enabler = meta.participants.find(p => p.id === chat.antiSwGrup_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin) {
				chat.antiSwGrup = false
				delete chat.antiSwGrup_enabledBy
				continue
			}
		}

		// Hapus status grup (SW Grup)
		try {
			await this.sendMessage('status@broadcast', { delete: m.key })
		} catch (e) {
			try {
				await this.chatModify({
					clear: { messages: [{ id: m.key, fromMe: false }] }
				}, 'status@broadcast')
			} catch (e2) {}
		}

		// Kirim peringatan (tanpa kick)
		var warnMsg = await this.sendMessage(groupJid, {
			text: `⚠️ *SW GRUP TERDETEKSI* ⚠️\n\nStatus grup telah dihapus otomatis karena melanggar aturan grup ini.\n\nMohon untuk tidak mengulanginya.\n\n_Fitur keamanan oleh Benniismael_`
		}).catch(() => null)
		
		if (warnMsg) {
			setTimeout(async () => {
				try { await this.sendMessage(groupJid, { delete: warnMsg.key }) } catch (e) {}
			}, CONFIG.WARN_DELETE_DELAY)
		}
	}
}

module.exports = handler
