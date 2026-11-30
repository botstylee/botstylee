var handler = async (m, { conn, usedPrefix }) => {
    if (!m.quoted) {
        return conn.reply(m.chat, `Reply pesan bot yang mau dihapus dengan command *${usedPrefix}del*`, m)
    }

    var quotedKey = m.quoted.vM?.key || m.quoted.key
    if (!quotedKey) {
        return conn.reply(m.chat, 'Gagal mendapatkan ID pesan yang mau dihapus.', m)
    }

    var isFromBot = !!quotedKey.fromMe || !!m.quoted.fromMe || !!m.quoted.isBaileys
    if (!isFromBot) {
        return conn.reply(m.chat, 'Pesan tersebut bukan dikirim oleh bot!', m)
    }

    var targetChat = m.quoted.chat || quotedKey.remoteJid || m.chat

    try {
        await conn.sendMessage(targetChat, { delete: quotedKey })
        await m.react('✅')
    } catch (e) {
        console.error('[delete] Error:', e)
        await conn.reply(m.chat, 'Gagal menghapus pesan: ' + (e.message || e), m)
    }
}

handler.help = ['del (reply)', 'delete (reply)']
handler.tags = ['tools']
handler.command = /^del(ete)?$/i

module.exports = handler
