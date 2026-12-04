var handler = async (m, { conn, usedPrefix, isAdmin, isBotAdmin, isOwner }) => {
    if (!m.quoted) {
        return conn.reply(m.chat, `Reply pesan yang mau dihapus dengan command *${usedPrefix}del*`, m)
    }

    // 1. Dapatkan Key pesan yang di-reply
    var quotedKey = m.quoted.vM?.key || m.quoted.key
    if (!quotedKey || !quotedKey.id) {
        return conn.reply(m.chat, 'Gagal mendapatkan ID pesan yang mau dihapus.', m)
    }

    // 2. Deteksi apakah pesan tersebut dari bot
    var botJid = conn.user?.id || conn.user?.jid || ''
    var quotedSender = m.quoted.sender || quotedKey.participant || quotedKey.remoteJid || ''
    var isFromBot = !!quotedKey.fromMe || !!m.quoted.fromMe || !!m.quoted.isBaileys || (quotedSender && quotedSender.split('@')[0] === botJid.split('@')[0])

    // 3. Validasi Izin
    if (m.isGroup) {
        // Di Grup: Hanya Admin atau Owner yang boleh menghapus
        if (!isAdmin && !isOwner) {
            return conn.reply(m.chat, '❌ Command ini hanya untuk *admin grup* atau *owner bot*.', m)
        }
        // Jika yang mau dihapus pesan orang lain, bot HARUS admin
        if (!isFromBot && !isBotAdmin) {
            return conn.reply(m.chat, '❌ Bot harus menjadi *admin grup* untuk menghapus pesan orang lain.', m)
        }
    } else {
        // Di Private Chat: Member biasa hanya bisa hapus pesan bot
        if (!isOwner && !isFromBot) {
            return conn.reply(m.chat, '❌ Pesan tersebut bukan dikirim oleh bot!', m)
        }
    }

    // 4. Tentukan target chat dan lengkapi Key
    var targetChat = m.quoted.chat || quotedKey.remoteJid || m.chat
    var finalKey = {
        remoteJid: targetChat,
        fromMe: quotedKey.fromMe ?? isFromBot,
        id: quotedKey.id,
        participant: quotedKey.participant
    }

    // Di grup, participant WAJIB ada
    if (targetChat.endsWith('@g.us') && !finalKey.participant) {
        finalKey.participant = quotedSender || m.sender
    }

    // 5. Eksekusi Hapus
    try {
        await conn.sendMessage(targetChat, { delete: finalKey })
        await m.react('✅').catch(() => {})
    } catch (e) {
        console.error('[delete] Error:', e)
        await conn.reply(m.chat, '❌ Gagal menghapus pesan: ' + (e.message || e), m)
    }
}

handler.help = ['del (reply)', 'delete (reply)']
handler.tags = ['tools', 'group']
handler.command = /^del(ete)?$/i

module.exports = handler
