// owner-banchat.cjs
var handler = async (m, { conn, isOwner, text, isAdmin }) => {
    var who
    if (m.isGroup) {
        if (!(isAdmin || isOwner)) return global.dfail('admin', m, conn)
        if (isOwner) who = m.mentionedJid[0] ? m.mentionedJid[0] : m.quoted ? m.quoted.sender : text ? text.replace(/[^0-9]/g, '') + '@s.whatsapp.net' : m.chat
        else who = m.chat
    } else {
        if (!isOwner) return global.dfail('owner', m, conn)
        who = text ? text.replace(/[^0-9]/g, '') + '@s.whatsapp.net' : m.chat
    }
    try {
        if (!who) who = m.chat
        if (who.endsWith('g.us')) {
            if (!db.data.chats[who]) db.data.chats[who] = {}
            db.data.chats[who].isBanned = true
        } else {
            if (!db.data.users[who]) db.data.users[who] = {}
            db.data.users[who].banned = true
        }
        var nano = await conn.getName(who).catch(() => null)
        m.reply(`*${conn.user.name} sekarang tidak aktif dichat ${nano == undefined ? 'ini' : nano}.*`)
    } catch (e) {
        throw `jid tidak ada didatabase!`
    }
}
handler.help = ['ban']
handler.tags = ['owner', 'group']
handler.command = /^ban(chat)?$/i
module.exports = handler
