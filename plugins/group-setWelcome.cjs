// Set pesan welcome
var handler = async (m, { conn, text, isROwner, isOwner }) => {
    if (!text) throw 'Teksnya mana?'
    if (isROwner) global.conn.welcome = text
    else if (isOwner) conn.welcome = text
    else if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
    else db.data.chats[m.chat].sWelcome = text
    m.reply('Welcome berhasil diatur\n@user (Mention)\n@subject (Judul Grup)')
}

handler.help = ['setwelcome <teks>']
handler.tags = ['group']
handler.command = /^setwelcome$/i
handler.group = true
handler.admin = true
module.exports = handler
