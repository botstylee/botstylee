var handler = async (m, {
	text,
	conn
}) => {
	if (!db.data.users[m.sender]) db.data.users[m.sender] = {}
	var user = db.data.users[m.sender]
	
	// FIX: Pastikan text tidak undefined
	text = text || ''
	
	user.afk = +new Date
	user.afkReason = text
	
	var name = await conn.getName(m.sender)
	
	m.reply(`
  ${name} is now AFK${text ? ': ' + text : ''}
  `.trim())
}

handler.help = ['afk [alasan]']
handler.tags = ['main']
handler.command = /^afk$/i

module.exports = handler
