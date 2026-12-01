module.exports = {
	after: async function(m) { // FIX: Tambahkan 'async'
		if (!db.data.users[m.sender]) db.data.users[m.sender] = {}
		var sender = db.data.users[m.sender]
		
		if (sender.afk > -1) {
			m.reply(`
  Kamu berhenti AFK${sender.afkReason ? ' setelah ' + sender.afkReason : ''}
  Selama ${(new Date - sender.afk).toTimeString()}
  `.trim())
			sender.afk = -1
			sender.afkReason = ''
		}

		var jids = [...new Set([...(m.mentionedJid || []), ...(m.quoted ? [m.quoted.sender] : [])])]
		var afkList = []

		for (var jid of jids) {
			var target = db.data.users[jid]
			if (!target) continue
			
			var afkTime = target.afk
			if (!afkTime || afkTime < 0) continue
			if (jid === m.sender) continue

			var reason = target.afkReason || ''
			var name = await m.conn.getName(jid) // Ini butuh 'async'
			
			afkList.push(`• @${jid.split('@')[0]} (${name})\n  Alasan: ${reason ? reason : '-'}\n  Selama: ${(new Date - afkTime).toTimeString()}`)
		}

		if (afkList.length > 0) {
			var text = `💤 *PEMBERITAHUAN AFK* 💤\n\nJangan tag dia karena sedang AFK:\n\n${afkList.join('\n\n')}`
			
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
