var handler = m => m

function isCrashPayload(msg) {
	if (!msg) return false
	let depth = 0, cur = msg
	while (cur && typeof cur === 'object' && depth < 60) {
		const keys = Object.keys(cur)
		if (keys.length === 1 && keys[0].endsWith('Message')) {
			cur = cur[keys[0]]
			depth++
		} else break
	}
	if (depth >= 8) return true
	if (msg.protocolMessage?.placeholderResendMessage) return true
	const ctx = msg.messageContextInfo
	if (ctx?.deviceListMetadata) {
		const dlm = ctx.deviceListMetadata
		if (dlm.senderKeyHash || dlm.recipientKeyHash) {
			if ((dlm.senderKeyHash?.length || 0) > 100) return true
		}
	}
	return false
}

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiForceClose) return

	var meta
	try { meta = await this.groupMetadata(m.chat) } catch (e) { return }

	// Guard: enabler harus admin
	if (chat.antiForceClose_enabledBy) {
		var enabler = meta.participants.find(p => p.id === chat.antiForceClose_enabledBy)
		var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
		var ownerJid0 = (global.nomorown || '') + '@s.whatsapp.net'
		if (!enablerIsAdmin && m.sender !== ownerJid0) {
			chat.antiForceClose = false
			delete chat.antiForceClose_enabledBy
			return
		}
	}

	if (!isCrashPayload(m.message)) return

	var sender = m.sender
	var p = meta.participants.find(p => p.id === sender)
	var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'

	// Hapus pesan (selalu)
	try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

	// Admin/owner kebal
	if (isAdmin || sender === ownerJid) return

	var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
	var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
	var kicked = false
	if (isBotAdmin) {
		try {
			await this.groupParticipantsUpdate(m.chat, [sender], 'remove')
			kicked = true
		} catch (e) {}
	}

	await this.sendMessage(m.chat, {
		text: `🚨 *CRASH PAYLOAD TERDETEKSI* 🚨\n\n@${sender.split('@')[0]} ${kicked ? 'telah ditendang' : 'terdeteksi'} karena mengirim pesan berbahaya yang bisa membuat WhatsApp crash.\n\n_Fitur keamanan oleh Benniismael_`,
		mentions: [sender]
	})
}

module.exports = handler
