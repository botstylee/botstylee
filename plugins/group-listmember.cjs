// Daftar member grup
var handler = async (m, { conn, isAdmin, isBotAdmin }) => {
    if (!m.isGroup) return m.reply('Fitur ini hanya bisa digunakan di grup.')

    var metadata = await conn.groupMetadata(m.chat).catch(() => null)
    if (!metadata?.participants) return m.reply('Gagal mengambil data grup.')

    var participants = metadata.participants || []
    var admins = participants.filter(v => v.admin === 'admin' || v.admin === 'superadmin')
    var members = participants.filter(v => !v.admin)

    var adminList = admins.length > 0 ? admins.map((v, i) => {
        var jid = v.id || v.jid || ''
        var name = v.notify || v.name || jid.split('@')[0]
        var role = v.admin === 'superadmin' ? '👑' : '⭐'
        return `${role} ${i + 1}. @${jid.split('@')[0]} ~ ${name}`
    }).join('\n') : '_Tidak ada admin_'

    var memberList = members.length > 0 ? members.map((v, i) => {
        var jid = v.id || v.jid || ''
        var name = v.notify || v.name || jid.split('@')[0]
        return `👤 ${i + 1}. @${jid.split('@')[0]} ~ ${name}`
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

    var mentions = participants.map(v => v.id || v.jid).filter(Boolean)

    await conn.sendMessage(m.chat, { text: txt, mentions }, { quoted: m })
}

handler.command = /^(listmember|memberaktif|listaktif)$/i
handler.help = ['listmember']
handler.tags = ['group']
handler.group = true

module.exports = handler
