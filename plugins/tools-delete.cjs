var handler = async (m, { conn, isBotAdmin }) => {
    if (!m.quoted) {
        return conn.reply(m.chat, 'Reply pesan yang mau dihapus dengan command *.del*', m)
    }

    var quotedKey = m.quoted.vM?.key || m.quoted.key
    if (!quotedKey) {
        return conn.reply(m.chat, 'Gagal mendapatkan ID pesan.', m)
    }

    var isFromBot = !!quotedKey.fromMe || !!m.quoted.fromMe || !!m.quoted.isBaileys
    var targetChat = m.quoted.chat || quotedKey.remoteJid || m.chat

    if (m.isGroup && isBotAdmin) {
        try {
            await conn.sendMessage(targetChat, { delete: quotedKey })
            await m.react('✅')
        } catch (e) {
            console.error('[delete] Error (grup):', e)
            await conn.reply(m.chat, 'Gagal menghapus pesan: ' + (e.message || e), m)
        }
        return
    }

    if (!isFromBot) {
        return conn.reply(m.chat, 'Pesan tersebut bukan dikirim oleh bot!', m)
    }

    try {
        await conn.sendMessage(targetChat, { delete: quotedKey })
        await m.react('✅')
    } catch (e) {
        console.error('[delete] Error (pribadi):', e)
        await conn.reply(m.chat, 'Gagal menghapus pesan: ' + (e.message || e), m)
    }
}

handler.help = ['del (reply)', 'delete (reply)']
handler.tags = ['tools']
handler.command = /^del(ete)?$/i

module.exports = handler
