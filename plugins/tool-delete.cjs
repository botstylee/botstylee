var handler = async (m, { conn, isAdmin, isBotAdmin, isOwner }) => {
    if (!m.quoted) return conn.reply(m.chat, 'Reply pesan yang mau dihapus dengan command *.del*', m)

    // ✅ PERBAIKAN: ambil key dari vM (bukan m.quoted.key yang undefined)
    var quotedKey = m.quoted.vM?.key
    if (!quotedKey || !quotedKey.id) {
        return conn.reply(m.chat, 'Gagal mendapatkan ID pesan (key tidak lengkap).', m)
    }

    var targetChat = m.quoted.chat || quotedKey.remoteJid || m.chat

    // ✅ PERBAIKAN: cek isFromBot dengan nomor (LID/PN safe)
    function getNumber(jid) {
        if (!jid) return ''
        return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
    }

    var botIds = [conn.user?.id, conn.user?.jid, conn.user?.lid].filter(Boolean)
    var botNums = botIds.map(getNumber).filter(Boolean)
    var quotedSender = m.quoted.sender || quotedKey.participant || quotedKey.remoteJid || ''
    var quotedSenderNum = getNumber(quotedSender)

    var isFromBot = quotedKey.fromMe === true ||
        m.quoted.isBaileys === true ||
        (quotedSenderNum && botNums.includes(quotedSenderNum))

    if (m.isGroup) {
        if (!isAdmin && !isOwner) return conn.reply(m.chat, '❌ Command ini hanya untuk *admin grup* atau *owner bot*.', m)
        if (!isFromBot && !isBotAdmin) return conn.reply(m.chat, '❌ Bot harus menjadi *admin grup* untuk menghapus pesan orang lain.', m)
    } else {
        if (!isOwner && !isFromBot) return conn.reply(m.chat, '❌ Pesan tersebut bukan dikirim oleh bot!', m)
    }

    // ✅ PERBAIKAN: bangun finalKey dengan participant yang benar
    var finalKey = {
        remoteJid: targetChat,
        fromMe: quotedKey.fromMe ?? isFromBot,
        id: quotedKey.id
    }

    // ✅ participant wajib untuk grup
    if (targetChat.endsWith('@g.us')) {
        finalKey.participant = quotedKey.participant || quotedSender || m.sender
    }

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
