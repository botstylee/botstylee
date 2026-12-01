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

	// FIX: guard — fitur hanya boleh aktif kalau yang enable adalah admin saat ini
	if (chat.antiLink_enabledBy) {
		try {
			var enabler = participants.find(p => p.id === chat.antiLink_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin && !isOwner) {
				// Enabler bukan admin lagi → auto nonaktifkan
				chat.antiLink = false
				delete chat.antiLink_enabledBy
				return true
			}
		} catch (e) {}
	}

	var isPrivileged = isAdmin || isOwner
	var groupAdmins = participants.filter(p => p.admin)
	var listAdmin = groupAdmins.map((v, i) => `${i + 1}. @${v.id.split('@')[0]}`).join('\n')

	if (isBotAdmin) {
		try {
			var linkThisGroup = `https://chat.whatsapp.com/${await this.groupInviteCode(m.chat)}`
			if (m.text.includes(linkThisGroup)) return true
		} catch (e) {}
	}

	try {
		await conn.sendMessage(m.chat, { delete: m.key })
	} catch (e) {
		console.error('Gagal hapus pesan link:', e)
	}

	var senderName = m.pushName || 'Kak'
	var groupName = groupMetadata?.subject || 'grup ini'

	var warning = isPrivileged
		? `🚫 *LINK GRUP TERDETEKSI*\n\nHai *${senderName}*\nKamu mengirim link grup di *${groupName}*.\n\n📌 Mengirim link grup dilarang.\n⚠️ Pesan kamu telah dihapus otomatis.\nKarena kamu *admin/owner*, kamu tidak dikeluarkan.\n\nTerima kasih 🙏`
		: `🚫 *LINK GRUP TERDETEKSI*\n\nHai *${senderName}*\nKamu mengirim link grup di *${groupName}*.\n\n📌 Mengirim link grup dilarang.\n⚠️ Pesan kamu telah dihapus otomatis.\n${isBotAdmin ? '🚪 Kamu akan *dikeluarkan* dari grup.' : '🚪 Kamu *akan dikeluarkan* jika bot jadi admin.'}\n\nAdmin grup:\n${listAdmin || '- (tidak ada admin)'}\n\nTerima kasih 🙏`

	await conn.reply(m.chat, warning, m, { mentions: groupAdmins.map(v => v.id) })

	// FIX: jangan kick kalau target admin/owner
	if (isBotAdmin && !isPrivileged) {
		try {
			await conn.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
		} catch (e) {
			console.error('Gagal kick member:', e)
		}
	}
	return true
}

handler.group = true
module.exports = handler
