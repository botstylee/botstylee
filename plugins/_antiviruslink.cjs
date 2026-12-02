var handler = m => m

var DANGER_EXT = /\.(apk|exe|scr|bat|vbs|jar|msi|cmd|com|pif|reg|hta|wsf|ps1|dll|sys|drv|zip|rar|7z|docm|xlsm|pptm|iso|img|bin|torrent)(\?|$)/i

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiVirusLink) return

	var meta
	try { meta = await this.groupMetadata(m.chat) } catch (e) { return }

	// Guard: enabler harus admin
	if (chat.antiVirusLink_enabledBy) {
		var enabler = meta.participants.find(p => p.id === chat.antiVirusLink_enabledBy)
		var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
		var ownerJid0 = (global.nomorown || '') + '@s.whatsapp.net'
		if (!enablerIsAdmin && m.sender !== ownerJid0) {
			chat.antiVirusLink = false
			delete chat.antiVirusLink_enabledBy
			return
		}
	}

	var sender = m.sender
	var p = meta.participants.find(p => p.id === sender)
	var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (isAdmin || sender === ownerJid) return

	var text = m.text || ''
	if (!text) return

	var urlRegex = /https?:\/\/[^\s]+/gi
	var urls = text.match(urlRegex) || []

	for (var url of urls) {
		var pathOnly = url.split('?')[0]
		var filename = pathOnly.split('/').pop()
		if (!DANGER_EXT.test(pathOnly)) continue

		try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

		var kicked = false
		try {
			var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
			var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
			if (isBotAdmin) {
				await this.groupParticipantsUpdate(m.chat, [sender], 'remove')
				kicked = true
			}
		} catch (e) {}

		await this.sendMessage(m.chat, {
			text: `🚨 *LINK VIRUS TERDETEKSI* 🚨\n\n@${sender.split('@')[0]} ${kicked ? 'telah ditendang' : 'terdeteksi'} karena mengirim file berbahaya (${filename}).\n\n_Fitur keamanan oleh Benniismael_`,
			mentions: [sender]
		})
		return
	}
}

module.exports = handler
