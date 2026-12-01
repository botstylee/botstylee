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

	// Cek apakah link yang dikirim adalah link grup ini sendiri → izinkan
	if (isBotAdmin) {
		try {
			var linkThisGroup = `https://chat.whatsapp.com/${await this.groupInviteCode(m.chat)}`
			if (m.text.includes(linkThisGroup)) return true
		} catch (e) {}
	}

	// Hapus pesan link
	try {
		await conn.sendMessage(m.chat, { delete: m.key })
	} catch (e) {
		console.error('Gagal hapus pesan link:', e)
	}

	// Kirim peringatan (tanpa kata-kata kick)
	var senderName = m.pushName || 'Kak'
	var groupName = groupMetadata?.subject || 'grup ini'

	var warning = `🚫 *LINK GRUP TERDETEKSI*\n\nHai *${senderName}*\nKamu mengirim link grup di *${groupName}*.\n\n📌 Mengirim link grup dilarang di grup ini.\n⚠️ Pesan kamu telah dihapus otomatis oleh sistem.\n\nMohon untuk tidak mengulanginya. Terima kasih 🙏`

	await conn.reply(m.chat, warning, m)

	return true
}

handler.group = true
module.exports = handler
