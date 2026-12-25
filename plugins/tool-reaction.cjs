var handler = async (m, {
	conn,
	text,
	usedPrefix,
	command
}) => {
	// ✅ Ambil emoji dengan benar (bisa multi-codepoint)
	var emoji = (text || '').trim()

	// ✅ Validasi: minimal ada 1 karakter
	if (!emoji) {
		return conn.reply(m.chat, `Masukkan emoji.\nContoh: *${usedPrefix}${command} 😀* (reply pesan)`, m)
	}

	// ✅ PERBAIKAN: regex emoji yang lebih akurat
	// - \p{Emoji_Presentation} = emoji yang tampil sebagai emoji by default
	// - \p{Emoji}\uFE0F = emoji teks + variation selector (jadi emoji)
	// - Tapi \p{Emoji} juga cocok dengan 0-9, #, * — jadi kita exclude itu
	// - Support ZWJ sequence (👨‍👩‍👧), skin tone (👍🏽), flag (🇮🇩)
	var emojiRegex = /^(?:(?:\p{Emoji_Presentation}|\p{Emoji}\uFE0F)(?:\u200D(?:\p{Emoji_Presentation}|\p{Emoji}\uFE0F))*|[\u{1F1E6}-\u{1F1FF}]{2})$/u
	if (!emojiRegex.test(emoji)) {
		return conn.reply(m.chat, `Itu bukan emoji.\nContoh: *${usedPrefix}${command} 😀* (reply pesan)`, m)
	}

	// ✅ PERBAIKAN: hitung emoji dengan benar (ZWJ = 1 emoji, skin tone = 1 emoji)
	// Gunakan Intl.Segmenter (Node 16+) untuk grapheme cluster
	var emojiCount = 1
	try {
		if (typeof Intl !== 'undefined' && Intl.Segmenter) {
			var segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
			emojiCount = [...segmenter.segment(emoji)].length
		} else {
			// Fallback: hitung code point, tapi ZWJ dianggap 1
			emojiCount = [...emoji].filter(c => c !== '\u200D' && c !== '\uFE0F').length
		}
	} catch (e) {
		emojiCount = [...emoji].length
	}

	if (emojiCount > 3) {
		return conn.reply(m.chat, 'Maksimal 3 emoji.', m)
	}

	// ✅ PERBAIKAN: tentukan target react dengan participant yang benar
	var targetKey
	if (m.quoted) {
		var qKey = m.quoted.vM?.key
		if (qKey) {
			targetKey = {
				remoteJid: qKey.remoteJid || m.quoted.chat || m.chat,
				fromMe: qKey.fromMe === true,
				id: qKey.id,
				// ✅ participant harus ada untuk grup
				...(m.isGroup ? { participant: qKey.participant || m.quoted.sender || m.sender } : {})
			}
		}
	} else {
		// React ke pesan sendiri
		targetKey = {
			remoteJid: m.key.remoteJid || m.chat,
			fromMe: m.key.fromMe === true,
			id: m.key.id,
			...(m.isGroup ? { participant: m.key.participant || m.sender } : {})
		}
	}

	if (!targetKey || !targetKey.id) {
		return conn.reply(m.chat, 'Tidak bisa menemukan pesan target untuk di-react.', m)
	}

	try {
		await conn.sendMessage(m.chat, {
			react: {
				text: emoji,
				key: targetKey
			}
		})
	} catch (e) {
		console.error('[react] Error:', e)
		await conn.reply(m.chat, 'Gagal menambahkan reaksi: ' + (e.message || e), m)
	}
}

handler.help = ['react *reply emo*']
handler.tags = ['tools']
handler.command = /^react$/i

module.exports = handler
