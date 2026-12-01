module.exports = {
	after(m) {
		if (!db.data.users[m.sender]) db.data.users[m.sender] = {}
		var sender = db.data.users[m.sender]
		
		// 1. Cek jika pengirim pesan ternyata sedang AFK, maka matikan AFK-nya
		if (sender.afk > -1) {
			m.reply(`
  Kamu berhenti AFK${sender.afkReason ? ' setelah ' + sender.afkReason : ''}
  Selama ${(new Date - sender.afk).toTimeString()}
  `.trim())
			sender.afk = -1
			sender.afkReason = ''
		}

		// 2. Cek orang yang di-tag atau di-reply
		var jids = [...new Set([...(m.mentionedJid || []), ...(m.quoted ? [m.quoted.sender] : [])])]
		var afkList = []

		for (var jid of jids) {
			var target = db.data.users[jid]
			if (!target) continue
			
			var afkTime = target.afk
			if (!afkTime || afkTime < 0) continue
			
			// FIX: Jangan tag diri sendiri
			if (jid === m.sender) continue

			var reason = target.afkReason || ''
			var name = await m.conn.getName(jid)
			
			afkList.push(`• @${jid.split('@')[0]} (${name})\n  Alasan: ${reason ? reason : '-'}\n  Selama: ${(new Date - afkTime).toTimeString()}`)
		}

		// FIX: Gabungkan semua balasan AFK menjadi 1 pesan agar tidak dianggap spam
		if (afkList.length > 0) {
			var text = `💤 *PEMBERITAHUAN AFK* 💤\n\nJangan tag dia karena sedang AFK:\n\n${afkList.join('\n\n')}`
			
			// Pakai sendMessage agar lebih stabil di Baileys 7.x
			if (m.conn && m.conn.sendMessage) {
				m.conn.sendMessage(m.chat, { 
					text: text, 
					mentions: jids.filter(j => db.data.users[j] && db.data.users[j].afk > -1)
				}, { quoted: m }).catch(() => {})
			} else {
				m.reply(text, null, { mentions: jids.filter(j => db.data.users[j] && db.data.users[j].afk > -1) })
			}
		}
		
		return true
	}
}
