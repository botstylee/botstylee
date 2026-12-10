import { areJidsSameUser } from '@whiskeysockets/baileys'

var handler = async (m, { conn, participants, isAdmin, isBotAdmin, isOwner, args }) => {
    // 1. Pastikan ini di dalam grup
    if (!m.isGroup) return m.reply('Command ini hanya bisa digunakan di dalam grup.')

    // 2. Cek hak akses (Harus Admin Grup atau Owner Bot)
    if (!isAdmin && !isOwner) return m.reply('Kamu harus menjadi admin grup atau owner bot untuk menggunakan command ini.')

    // 3. Cek apakah bot adalah admin
    if (!isBotAdmin) return m.reply('Jadikan bot sebagai admin grup terlebih dahulu agar bisa mengeluarkan anggota.')

    // 4. Tentukan Target (Prioritas: Mention -> Reply -> Ketik Nomor)
    var target = null

    if (m.mentionedJid && m.mentionedJid.length > 0) {
        target = m.mentionedJid[0]
    } else if (m.quoted) {
        target = m.quoted.sender
    } else if (args[0]) {
        // Jika user mengetik nomor (misal: 628xxx)
        var number = args[0].replace(/[^0-9]/g, '')
        if (number) target = number + '@s.whatsapp.net'
    }

    if (!target) {
        return m.reply('Tag orangnya, reply pesannya, atau ketik nomornya.\nContoh: .kick @user')
    }

    // 5. Cek apakah target adalah bot itu sendiri
    if (areJidsSameUser(target, conn.user.id)) {
        return m.reply('Tidak bisa mengeluarkan bot sendiri.')
    }

    // 6. Cari data target di metadata grup (untuk validasi admin & mendapatkan JID valid)
    // Kita cocokkan menggunakan JID atau LID
    var targetData = participants.find(p => areJidsSameUser(p.id, target) || p.lid === target)

    if (!targetData) {
        return m.reply('Target tidak ditemukan di dalam grup ini.')
    }

    // 7. Pastikan target bukan admin (kecuali yang menendang adalah owner bot)
    if ((targetData.admin === 'admin' || targetData.admin === 'superadmin') && !isOwner) {
        return m.reply('Tidak bisa mengeluarkan sesama admin grup!')
    }

    try {
        // 8. Eksekusi Kick — FIX: pakai groupParticipantsUpdate, karena conn.kick
        //    TIDAK ADA di Baileys (versi lama selalu gagal kick)
        await conn.groupParticipantsUpdate(m.chat, [targetData.id], 'remove')

        await m.reply(`✅ Berhasil mengeluarkan @${targetData.id.split('@')[0]} dari grup.`, null, {
            mentions: [targetData.id]
        })
    } catch (e) {
        console.error('[kick] Error:', e.message)
        await m.reply(`❌ Gagal mengeluarkan target: ${e.message}`)
    }
}

handler.help = ['kick @user', 'kick (reply)']
handler.tags = ['group']
handler.command = /^(kick)$/i

handler.group = true
handler.botAdmin = true
handler.admin = true

export default handler
