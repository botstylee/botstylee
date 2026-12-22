var handler = async (m, { conn, isAdmin, isBotAdmin, isOwner }) => {
    if (!m.quoted) return conn.reply(m.chat, 'Reply pesan yang mau dihapus dengan command *.del*', m)

    var quotedKey = m.quoted.vM?.key || m.quoted.key
    if (!quotedKey || !quotedKey.id) return conn.reply(m.chat, 'Gagal mendapatkan ID pesan (key tidak lengkap).', m)

    var targetChat = m.quoted.chat || quotedKey.remoteJid || m.chat
    var botJid = conn.user?.id || conn.user?.jid || ''
    var quotedSender = m.quoted.sender || quotedKey.participant || quotedKey.remoteJid || ''
    var isFromBot = quotedKey.fromMe === true || m.quoted.fromMe === true || m.quoted.isBaileys === true ||
        (quotedSender && botJid && quotedSender.split('@')[0] === botJid.split('@')[0])

    if (m.isGroup) {
        if (!isAdmin && !isOwner) return conn.reply(m.chat, '❌ Command ini hanya untuk *admin grup* atau *owner bot*.', m)
        if (!isFromBot && !isBotAdmin) return conn.reply(m.chat, '❌ Bot harus menjadi *admin grup* untuk menghapus pesan orang lain.', m)
    } else {
        if (!isOwner && !isFromBot) return conn.reply(m.chat, '❌ Pesan tersebut bukan dikirim oleh bot!', m)
    }

    var finalKey = {
        remoteJid: targetChat,
        fromMe: quotedKey.fromMe ?? isFromBot,
        id: quotedKey.id,
        participant: quotedKey.participant
    }
    if (targetChat.endsWith('@g.us') && !finalKey.participant) finalKey.participant = quotedSender || m.sender

    try {
        await conn.sendMessage(targetChat, { delete: finalKey })
        await m.react('✅').catch(() => {})
    } catch (e) {
        console.error('[delete] Error:', e)
        await conn.reply(m.chat, '❌ Gagal menghapus pesan: ' + (e.message || e), m).catch(() => {})
    }
}

handler.help = ['del (reply)', 'delete (reply)']
handler.tags = ['tools', 'group']
handler.command = /^del(ete)?$/i
handler.group = false
handler.admin = false
handler.botAdmin = false
module.exports = handler
