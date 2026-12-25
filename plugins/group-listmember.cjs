var handler = async (m, { conn, isAdmin, isBotAdmin }) => {
    if (!m.isGroup) return m.reply('Fitur ini hanya bisa digunakan di grup.')

    var metadata = await conn.groupMetadata(m.chat).catch(() => null)
    if (!metadata?.participants) return m.reply('Gagal mengambil data grup.')

    var participants = metadata.participants || []
    var admins = participants.filter(v => v.admin === 'admin' || v.admin === 'superadmin')
    var members = participants.filter(v => !v.admin)

    // ✅ PERBAIKAN: ambil JID dari semua field
    function getJid(v) {
        return v.id || v.lid || v.phoneNumber || v.jid || ''
    }
    function getName(v) {
        var jid = getJid(v)
        return v.notify || v.name || String(jid).split('@')[0].split(':')[0]
    }
    function getNum(v) {
        var jid = getJid(v)
        return String(jid).split('@')[0].split(':')[0]
    }

    var adminList = admins.length > 0 ? admins.map((v, i) => {
        var role = v.admin === 'superadmin' ? '👑' : '⭐'
        return `${role} ${i + 1}. @${getNum(v)} ~ ${getName(v)}`
    }).join('\n') : '_Tidak ada admin_'

    var memberList = members.length > 0 ? members.map((v, i) => {
        return `👤 ${i + 1}. @${getNum(v)} ~ ${getName(v)}`
    }).join('\n') : '_Tidak ada member biasa_'

    var txt = `*📋 DAFTAR MEMBER AKTIF*\n\n` +
        `*• Subject:* ${metadata.subject || m.chat}\n` +
        `*• ID:* ${m.chat}\n` +
        `*• Total:* ${participants.length} member\n` +
        `*• Admin:* ${admins.length}\n` +
        `*• Member:* ${members.length}\n` +
        `*• isBotAdmin:* ${isBotAdmin}\n\n` +
        `*👑 ADMIN (${admins.length}):*\n${adminList}\n\n` +
        `*👤 MEMBER (${members.length}):*\n${memberList}\n\n` +
        `_Data diambil dari metadata grup saat ini._`

    var mentions = participants.map(v => getJid(v)).filter(Boolean)
    mentions = [...new Set(mentions)]

    await conn.sendMessage(m.chat, { text: txt, mentions }, { quoted: m })
}

handler.command = /^(listmember|memberaktif|listaktif)$/i
handler.help = ['listmember']
handler.tags = ['group']
handler.group = true

module.exports = handler
