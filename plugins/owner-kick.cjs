// plugins/owner-kick.cjs — Kick anggota grup (CommonJS)
// coded by BenniIsmael

var handler = async (m, { conn, participants, isAdmin, isBotAdmin, isOwner, args }) => {
    if (!m.isGroup) return m.reply('Command ini hanya bisa digunakan di dalam grup.')
    if (!isAdmin && !isOwner) return m.reply('Kamu harus menjadi admin grup atau owner bot untuk menggunakan command ini.')
    if (!isBotAdmin) return m.reply('Jadikan bot sebagai admin grup terlebih dahulu agar bisa mengeluarkan anggota.')

    // Tentukan target: Mention -> Reply -> Ketik nomor
    var target = null
    if (m.mentionedJid && m.mentionedJid.length > 0) {
        target = m.mentionedJid[0]
    } else if (m.quoted) {
        target = m.quoted.sender
    } else if (args && args[0]) {
        var number = String(args[0]).replace(/[^0-9]/g, '')
        if (number) target = number + '@s.whatsapp.net'
    }
    if (!target) return m.reply('Tag orangnya, reply pesannya, atau ketik nomornya.\nContoh: .kick @user')

    // Pengganti areJidsSameUser: bandingkan nomornya saja
    var norm = j => (j || '').split('@')[0].split(':')[0]

    var botNum = norm(conn.user?.id || conn.user?.jid || '')
    if (botNum && norm(target) === botNum) return m.reply('Tidak bisa mengeluarkan bot sendiri.')

    var targetData = (participants || []).find(p =>
        p && ((p.id && norm(p.id) === norm(target)) || (p.lid && norm(p.lid) === norm(target)))
    )
    if (!targetData) return m.reply('Target tidak ditemukan di dalam grup ini.')

    if ((targetData.admin === 'admin' || targetData.admin === 'superadmin') && !isOwner) {
        return m.reply('Tidak bisa mengeluarkan sesama admin grup!')
    }

    try {
        // FIX: groupParticipantsUpdate, karena conn.kick tidak ada di Baileys
        await conn.groupParticipantsUpdate(m.chat, [targetData.id], 'remove')
        await conn.sendMessage(m.chat, {
            text: '✅ Berhasil mengeluarkan @' + targetData.id.split('@')[0] + ' dari grup.',
            mentions: [targetData.id]
        }, { quoted: m })
    } catch (e) {
        console.error('[kick] Error:', e?.message || e)
        await m.reply('❌ Gagal mengeluarkan target: ' + (e?.message || e))
    }
}

handler.help = ['kick @user', 'kick (reply)']
handler.tags = ['group']
handler.command = /^(kick)$/i

handler.group = true
handler.botAdmin = true
handler.admin = true

module.exports = handler
