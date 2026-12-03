var handler = async (m, { conn, isAdmin, isBotAdmin, isOwner }) => {
	if (!m.quoted) {
		return conn.reply(m.chat, 'Reply pesan yang mau dihapus dengan command *.del*', m)
	}

	// === 1. AMBIL KEY YANG LENGKAP ===
	// Prioritas: vM.key (WebMessageInfo) > m.quoted.key (raw)
	var quotedKey = m.quoted.vM?.key || m.quoted.key
	if (!quotedKey || !quotedKey.id) {
		return conn.reply(m.chat, 'Gagal mendapatkan ID pesan (key tidak lengkap).', m)
	}

	// === 2. TENTUKAN CHAT TUJUAN ===
	var targetChat = m.quoted.chat || quotedKey.remoteJid || m.chat

	// === 3. DETEKSI APAKAH PESAN DARI BOT ===
	// Di 7.x, m.quoted.fromMe bisa undefined; pakai beberapa fallback
	var botJid = conn.user?.id || conn.user?.jid || ''
	var quotedSender = m.quoted.sender || quotedKey.participant || quotedKey.remoteJid || ''
	var isFromBot =
		quotedKey.fromMe === true ||
		m.quoted.fromMe === true ||
		m.quoted.isBaileys === true ||
		(quotedSender && botJid && quotedSender.split('@')[0] === botJid.split('@')[0])

	// === 4. VALIDASI IZIN ===
	if (m.isGroup) {
		// === GRUP: hanya admin grup / owner bot ===
		if (!isAdmin && !isOwner) {
			return conn.reply(m.chat, '❌ Command ini hanya untuk *admin grup* atau *owner bot*.', m)
		}

		// Bot harus admin untuk hapus pesan orang lain
		// (kalau pesan dari bot sendiri, tidak perlu bot admin — Baileys izinkan)
		if (!isFromBot && !isBotAdmin) {
			return conn.reply(m.chat, '❌ Bot harus menjadi *admin grup* untuk menghapus pesan orang lain.', m)
		}
	} else {
		// === PRIVATE CHAT: hanya owner bot ===
		if (!isOwner) {
			// Member biasa hanya bisa hapus pesan bot (fitur lama)
			if (!isFromBot) {
				return conn.reply(m.chat, '❌ Pesan tersebut bukan dikirim oleh bot!', m)
			}
		}
	}

	// === 5. LENGKAPI KEY UNTUK BAILEYS 7.x ===
	// Untuk grup, key.participant WAJIB ada, kalau tidak → silent fail
	var finalKey = {
		remoteJid: targetChat,
		fromMe: quotedKey.fromMe ?? isFromBot,
		id: quotedKey.id,
		participant: quotedKey.participant
	}
	if (targetChat.endsWith('@g.us') && !finalKey.participant) {
		finalKey.participant = quotedSender || m.sender
	}

	// === 6. EKSEKUSI HAPUS ===
	try {
		await conn.sendMessage(targetChat, { delete: finalKey })
		await m.react('✅').catch(() => {})
	} catch (e) {
		console.error('[delete] Error:', e)
		await conn.reply(m.chat, '❌ Gagal menghapus pesan: ' + (e.message || e), m).catch(() => {})
	}
}

handler.help = ['del (reply)', 'delete (reply)']
handler.tags = ['tools', 'group']
handler.command = /^del(ete)?$/i
handler.group = false // bisa dipakai di private juga (khusus owner)
handler.admin = false // validasi admin manual di dalam handler
handler.botAdmin = false // validasi botAdmin manual (hanya untuk hapus pesan orang lain)

module.exports = handler
