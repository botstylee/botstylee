// plugins/_antilink.cjs
var handler = m => m

// Regex fleksibel untuk mendeteksi link grup WhatsApp, Telegram, dan shortener umum
var linkRegex = /(?:https?:\/\/)?(?:chat\.whatsapp\.com\/[a-zA-Z0-9]+|wa\.me\/[0-9]+|t\.me\/[a-zA-Z0-9_]+|bit\.ly\/[a-zA-Z0-9]+|tinyurl\.com\/[a-zA-Z0-9]+|goo\.gl\/[a-zA-Z0-9]+)/gi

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
	if (!chat.antiLink) return true

	// Cek apakah pesan mengandung link
	var hasLink = linkRegex.test(m.text || '')
	linkRegex.lastIndex = 0 // Reset state regex
	if (!hasLink) return true

	// FIX: Ambil sender dari key.participant jika m.sender undefined (kasus LID)
	var sender = m.sender || m.key?.participant || m.participant
	if (!sender) {
		console.log('[antilink] ❌ Gagal mendeteksi pengirim (sender undefined)')
		return true
	}

	// Guard: pastikan yang mengaktifkan masih admin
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

	// Admin & owner kebal (pakai variabel sender yang sudah dipastikan ada)
	var senderP = participants.find(p => p.id === sender)
	var senderIsAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
	
	// Jika pengirim tidak ditemukan di list participants, kita anggap member biasa
	// KECUALI jika dia owner bot.
	if (senderIsAdmin || isOwner) {
		console.log(`[antilink] ${sender} adalah admin/owner, abaikan.`)
		return true
	}

	// Bot harus admin untuk hapus & kick
	if (!isBotAdmin) {
		console.log('[antilink] ❌ Bot bukan admin, tidak bisa hapus/kick.')
		return true
	}

	// === 1. HAPUS PESAN LINK ===
	var deleted = false
	try {
		await conn.sendMessage(m.chat, { delete: m.key })
		deleted = true
		console.log('[antilink] ✅ Hapus link dari', sender)
	} catch (e) {
		console.error('[antilink] ❌ Gagal hapus:', e.message)
	}

	// === 2. KICK PENGIRIM ===
	var kicked = false
	try {
		await conn.groupParticipantsUpdate(m.chat, [sender], 'remove')
		kicked = true
		console.log('[antilink] 👢 Kick', sender)
	} catch (e) {
		console.error('[antilink] ❌ Gagal kick:', e.message)
	}

	// === 3. NOTIFIKASI ===
	var senderName = m.pushName || 'Kak'
	var groupName = groupMetadata?.subject || 'grup ini'
	var notif = `🚫 *LINK TERDETEKSI* 🚫\n\n` +
		`👤 Pengirim: *${senderName}*\n` +
		`📛 Alasan: Mengirim link grup\n` +
		`🗑️ Pesan: ${deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌'}\n` +
		`👢 Kick: ${kicked ? 'Berhasil ✅' : 'Gagal (bot bukan admin?) ❌'}\n\n` +
		`_Fitur keamanan oleh Benniismael_`

	try {
		await conn.sendMessage(m.chat, { text: notif, mentions: [sender] })
	} catch (e) {
		console.error('[antilink] Gagal kirim notif:', e.message)
	}

	return true
}

handler.group = true
module.exports = handler
