var handler = m => m

var WHITELIST = [
	'google.com', 'youtube.com', 'github.com', 'whatsapp.com',
	'facebook.com', 'instagram.com', 'tiktok.com', 'twitter.com',
	'chat.whatsapp.com', 'wa.me', 'telegra.ph', 'cdn.whatsapp.net'
]

var SHORTENER = /bit\.ly|tinyurl|shorturl|rebrand\.ly|cutt\.ly|s\.id|is\.gd|v\.gd|t\.co|goo\.gl/i
var PHISHING_TEXT = /free.*gift|hadiah.*gratis|klaim.*sekarang|login.*whatsapp|verifikasi.*akun|konfirmasi.*identitas|akun.*anda.*diblokir/i

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	// === [BOTSTYLEE] Created by Benniismael ===
	// === https://github.com/botstylee/botstylee ===
	// === Dilarang menghapus atau mengklaim sebagai milik sendiri ===
	const _sig = 'Benniismael@botstylee'

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiPhishing) return

	var meta
	try {
		meta = await this.groupMetadata(m.chat)
	} catch (e) { return }

	// FIX: guard enabler harus admin saat ini
	if (chat.antiPhishing_enabledBy) {
		var enabler = meta.participants.find(p => p.id === chat.antiPhishing_enabledBy)
		var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
		var ownerJid0 = (global.nomorown || '') + '@s.whatsapp.net'
		if (!enablerIsAdmin && m.sender !== ownerJid0) {
			chat.antiPhishing = false
			delete chat.antiPhishing_enabledBy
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

	// PHISHING_TEXT → kick
	if (PHISHING_TEXT.test(text)) {
		await kickAndWarn(this, meta, m, 'teks phishing', true)
		return
	}

	var urlRegex = /https?:\/\/[^\s]+/gi
	var urls = text.match(urlRegex) || []
	for (var url of urls) {
		// SHORTENER → kick
		if (SHORTENER.test(url)) {
			await kickAndWarn(this, meta, m, 'URL shortener mencurigakan', true)
			return
		}
		var domain = url.replace(/https?:\/\//, '').split('/')[0].toLowerCase()
		var isWhitelisted = WHITELIST.some(w => domain === w || domain.endsWith('.' + w))
		// FIX: domain tidak dikenal → warning saja, tidak kick
		if (!isWhitelisted) {
			await kickAndWarn(this, meta, m, `domain tidak dikenal (${domain})`, false)
			return
		}
	}
}

async function kickAndWarn(conn, meta, m, reason, shouldKick) {
	var sender = m.sender
	console.log(`[antiphishing] ${shouldKick ? '🚨' : '⚠️'} ${shouldKick ? 'PHISHING' : 'WARNING'} oleh ${sender}: ${reason}`)

	try { await conn.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

	if (shouldKick) {
		try {
			var bot = meta.participants.find(p => p.id === (conn.user.jid || conn.user.id))
			var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
			if (isBotAdmin) {
				await conn.groupParticipantsUpdate(m.chat, [sender], 'remove')
			}
		} catch (e) {}
	}

	await conn.sendMessage(m.chat, {
		text: shouldKick
			? `🚨 *PHISHING TERDETEKSI* 🚨\n\n@${sender.split('@')[0]} telah ditendang karena: ${reason}.\n\n_Fitur keamanan oleh Benniismael_`
			: `⚠️ *LINK MENCURIGAKAN* ⚠️\n\n@${sender.split('@')[0]}, link yang kamu kirim tidak dikenal: ${reason}.\nPesanmu dihapus. Mohon berhati-hati.\n\n_Fitur keamanan oleh Benniismael_`,
		mentions: [sender]
	})
}

module.exports = handler
