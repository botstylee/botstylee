// Toggle reminder grup
var handler = async (m, { conn, text, usedPrefix, command }) => {
    if (!text) {
        await conn.sendPresenceUpdate('composing', m.chat)
        return conn.reply(m.chat, `*Format salah! Contoh :*\n\n	*○ ${usedPrefix + command} on*\n	*○ ${usedPrefix + command} off*`, m)
    }
    if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
    switch (text) {
        case "on": case "enable":
            if (db.data.chats[m.chat].reminder) return conn.reply(m.chat, `*reminder telah aktif pada grup ini.*`, m)
            await conn.sendPresenceUpdate('composing', m.chat)
            db.data.chats[m.chat].reminder = true
            conn.reply(m.chat, `*reminder berhasil diaktifkan.*`, m)
            break
        case "off": case "disable":
            if (!db.data.chats[m.chat].reminder) return conn.reply(m.chat, `*reminder belum aktif pada grup ini.*`, m)
            await conn.sendPresenceUpdate('composing', m.chat)
            db.data.chats[m.chat].reminder = false
            conn.reply(m.chat, `*reminder berhasil dimatikan.*`, m)
            break
        default:
            await conn.sendPresenceUpdate('composing', m.chat)
            conn.reply(m.chat, `*Format salah! Contoh :*\n\n	*○ ${usedPrefix + command} on*\n	*○ ${usedPrefix + command} off*`, m)
            break
    }
}

handler.command = /^(reminder)$/i
handler.help = ['reminder [on/off]']
handler.tags = ['group']
handler.group = true
handler.admin = true

module.exports = handler
