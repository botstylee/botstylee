// Pengumuman / hidetag
var handler = async (m, { conn, text, participants }) => {
    var users = participants.map(u => u.id).filter(Boolean)
    var txt = text || m.quoted?.text || m.msg?.caption || ''
    if (!txt) return m.reply('Tidak ada teks yang bisa dikirim.')

    await conn.sendMessage(m.chat, {
        text: txt,
        mentions: users
    }, { quoted: m })
}

handler.help = ['pengumuman', 'announce', 'hidetag'].map(v => v + ' [teks]')
handler.tags = ['group']
handler.command = /^(pengumuman|announce|hiddentag|hidetag)$/i
handler.group = true
handler.admin = true

module.exports = handler
