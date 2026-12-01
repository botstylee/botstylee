module.exports = {
	after(m) {
		var user = db.data.users[m.sender]
		if (user.afk > -1) {
			m.reply(`
  Kamu berhenti AFK${user.afkReason ? ' setelah ' + user.afkReason : ''}
  Selama ${(new Date - user.afk).toTimeString()}
  `.trim())
			user.afk = -1
			user.afkReason = ''
		}
		var jids = [...new Set([...(m.mentionedJid || []), ...(m.quoted ? [m.quoted.sender] : [])])]
		for (var jid of jids) {
			var user = db.data.users[jid]
			if (!user)
				continue
			var afkTime = user.afk
			if (!afkTime || afkTime < 0)
				continue
			var reason = user.afkReason || ''
			m.reply(`
  Jangan tag dia!
  Dia sedang AFK ${reason ? 'dengan alasan ' + reason : 'tanpa alasan'}
  Selama ${(new Date - afkTime).toTimeString()}
  `.trim())
		}
		return true
	}
}