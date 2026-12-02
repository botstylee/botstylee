var handler = m => m

var CONFIG = {
	WARN_DELETE_DELAY: 5000,
	MAX_MEDIA_PER_MINUTE: 3,
	CLEANUP_INTERVAL: 60000,
	MAX_WARN: 3
}

var mediaMap = new Map()

setInterval(() => {
	var now = Date.now()
	for (var [key, entry] of mediaMap) {
		if (now - entry.first > 120000) mediaMap.delete(key)
	}
}, CONFIG.CLEANUP_INTERVAL).unref()

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiMedia) return

	var meta
	try { meta = await this.groupMetadata(m.chat) } catch (e) { return }

	// Guard: enabler harus admin
	if (chat.antiMedia_enabledBy) {
		var enabler = meta.participants.find(p => p.id === chat.antiMedia_enabledBy)
		var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
		var ownerJid0 = (global.nomorown || '') + '@s.whatsapp.net'
		if (!enablerIsAdmin && m.sender !== ownerJid0) {
			chat.antiMedia = false
			delete chat.antiMedia_enabledBy
			return
		}
	}

	var sender = m.sender
	var p = meta.participants.find(p => p.id === sender)
	var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (isAdmin || sender === ownerJid) return

	var mtype = m.mtype || ''
	var isMedia = /image|video|sticker|document|audio/i.test(mtype)
	if (!isMedia) return

	var key = `${m.chat}:${sender}`
	var now = Date.now()
	var entry = mediaMap.get(key)
	if (!entry || now - entry.first > 60000) entry = { count: 0, first: now, warned: 0 }
	entry.count++
	mediaMap.set(key, entry)

	try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

	var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
	var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'

	// FIX: kalau sudah lebih dari MAX_WARN, kick
	if (entry.count >= CONFIG.MAX_MEDIA_PER_MINUTE && isBotAdmin) {
		try {
			await this.groupParticipantsUpdate(m.chat, [sender], 'remove')
			await this.sendMessage(m.chat, {
				text: `🚨 *MEDIA DILARANG* 🚨\n\n@${sender.split('@')[0]} telah ditendang karena mengirim media terlalu banyak (${entry.count}x).\n\n_Fitur keamanan oleh Benniismael_`,
				mentions: [sender]
			})
			mediaMap.delete(key)
			return
		} catch (e) {}
	}

	var warnText = `⚠️ *MEDIA DILARANG* ⚠️\n\n@${sender.split('@')[0]}, media tidak diizinkan di grup ini. (${entry.count}/${CONFIG.MAX_MEDIA_PER_MINUTE})\n\n${entry.count >= CONFIG.MAX_MEDIA_PER_MINUTE ? 'Kamu akan ditendang jika lanjut.' : 'Pesanmu dihapus.'}\n\n_Fitur keamanan oleh Benniismael_`

	var warnMsg = await this.sendMessage(m.chat, { text: warnText, mentions: [sender] }).catch(() => null)
	if (warnMsg) {
		setTimeout(async () => {
			try { await this.sendMessage(m.chat, { delete: warnMsg.key }) } catch (e) {}
		}, CONFIG.WARN_DELETE_DELAY)
	}
}

module.exports = handler
