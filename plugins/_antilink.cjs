var handler = m => m

// FIX: regex lebih lengkap — grup, channel, shortener, link umum
var linkRegex = /chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{20,24})|wa\.me\/|t\.me\/|telegram\.me\/|bit\.ly\/|tinyurl\.com\/|goo\.gl\/|s\.id\/|cutt\.ly\/|shorturl\.at\/|is\.gd\/|v\.gd\/|rebrand\.ly\/|https?:\/\/[^\s]+\.(com|net|org|id|me|xyz|link|site|online|app|io)\b/gi

handler.before = async function (m, {
	conn,
	isAdmin,
	isBotAdmin,
	isOwner,
	participants,
	groupMetadata
}) {
	if (m.isBaileys && m.fromMe) return true
	if (!m.isGroup) return false

	var chat = db.data.chats[m.chat] || {}

	// Guard: fitur tidak aktif
	if (!chat.antiLink) return true

	// Cek link
	var isLink = linkRegex.exec(m.text || '')
	linkRegex.lastIndex = 0
	if (!isLink) return true

	// Guard: enabler harus admin
	if (chat.antiLink_enabledBy) {
		try {
			var enabler = participants.find(p => p.id === chat.antiLink_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin && !isOwner) {
				chat.antiLink = false
				delete chat.antiLink_enabledBy
				return true
			}
		} catch (e) {}
	}

	// Admin & owner kebal
	var senderP = participants.find(p => p.id === m.sender)
	var senderIsAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
	if (senderIsAdmin || isOwner) return true

	// Bot harus admin untuk hapus & kick
	if (!isBotAdmin) {
		console.log('[antilink] Bot bukan admin, tidak bisa hapus/kick.')
		return true
	}

	// === 1. HAPUS PESAN LINK ===
	var deleted = false
	try {
		await conn.sendMessage(m.chat, { delete: m.key })
		deleted = true
		console.log('[antilink] ✅ Hapus link dari', m.sender)
	} catch (e) {
		console.error('[antilink] ❌ Gagal hapus:', e.message)
	}

	// === 2. KICK PENGIRIM ===
	var kicked = false
	try {
		await conn.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
		kicked = true
		console.log('[antilink] 👢 Kick', m.sender)
	} catch (e) {
		console.error('[antilink] ❌ Gagal kick:', e.message)
	}

	// === 3. NOTIFIKASI ===
	var senderName = m.pushName || 'Kak'
	var groupName = groupMetadata?.subject || 'grup ini'
	var notif = `🚫 *LINK TERDETEKSI* 🚫\n\n` +
		`👤 Pengirim: *${senderName}*\n` +
		`📛 Alasan: Mengirim link\n` +
		`🗑️ Pesan: ${deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌'}\n` +
		`👢 Kick: ${kicked ? 'Berhasil ✅' : 'Gagal (bot bukan admin?) ❌'}\n\n` +
		`_Fitur keamanan oleh Benniismael_`

	try {
		await conn.sendMessage(m.chat, { text: notif, mentions: [m.sender] })
	} catch (e) {
		console.error('[antilink] Gagal kirim notif:', e.message)
	}

	return true
}

handler.group = true
module.exports = handler
