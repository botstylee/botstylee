var linkRegex = /chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{20,24})/i
var handler = m => m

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
	var isGroupLink = linkRegex.exec(m.text || '')
	
	// Pastikan fitur aktif
	if (!chat.antiLink || !isGroupLink) return true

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

	// Cek apakah bot admin
	if (!isBotAdmin) {
		console.log('[antilink] Bot bukan admin, tidak bisa menghapus pesan.')
		return true 
	}

	// Hapus pesan link (TANPA PANDANG BULU)
	try {
		await conn.sendMessage(m.chat, { delete: m.key })
		console.log('[antilink] Berhasil menghapus link grup di', m.chat)
	} catch (e) {
		console.error('[antilink] Gagal hapus pesan link:', e.message)
	}

	// Kirim peringatan
	var senderName = m.pushName || 'Kak'
	var groupName = groupMetadata?.subject || 'grup ini'
	
	// Teks peringatan (bisa kamu sesuaikan)
	var warning = `🚫 *LINK GRUP TERDETEKSI*\n\nHai *${senderName}*\nKamu mengirim link grup di *${groupName}*.\n\n📌 Mengirim link grup dilarang di grup ini.\n⚠️ Pesan kamu telah dihapus otomatis oleh sistem.\n\nMohon untuk tidak mengulanginya. Terima kasih 🙏`

	try {
		await conn.reply(m.chat, warning, m)
	} catch (e) {
		console.error('[antilink] Gagal kirim peringatan:', e.message)
	}

	return true
}

handler.group = true
module.exports = handler
