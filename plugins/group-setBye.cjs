// Set pesan goodbye
var handler = async (m, { conn, text, isROwner, isOwner }) => {
    if (!text) throw 'Teksnya mana?'
    if (isROwner) global.conn.bye = text
    else if (isOwner) conn.bye = text
    else if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
    else db.data.chats[m.chat].sBye = text
    m.reply('Bye berhasil diatur\n@user (Mention)')
}

handler.help = ['setbye <teks>']
handler.tags = ['group']
handler.command = /^setbye$/i
handler.group = true
handler.admin = true

module.exports = handler
