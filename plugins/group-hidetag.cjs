var handler = async (m, { conn, text }) => {
    if (!m.isGroup) return m.reply('Fitur ini hanya bisa digunakan di grup.')

    var metadata = await conn.groupMetadata(m.chat).catch(() => null)
    if (!metadata?.participants) return m.reply('Gagal mengambil data grup.')

    // ✅ PERBAIKAN: ambil JID dari semua field, jangan hanya id
    var users = metadata.participants
        .map(u => u.id || u.lid || u.phoneNumber || u.jid)
        .filter(Boolean)
        .map(jid => conn.decodeJid ? conn.decodeJid(jid) : jid)
        .filter(Boolean)
    users = [...new Set(users)]

    var txt = text || m.quoted?.text || ''
    if (!txt) return m.reply('Tidak ada teks yang bisa di-hidetag.')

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
