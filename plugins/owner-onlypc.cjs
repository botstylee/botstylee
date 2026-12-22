var handler = async (m, { conn, text, usedPrefix, command }) => {
    var botJid = conn.user?.id || conn.user?.jid || ''
    if (!botJid) return m.reply('Bot belum terhubung.')
    if (!db.data.settings[botJid]) db.data.settings[botJid] = {}

    if (!text) {
        await conn.sendPresenceUpdate('composing', m.chat)
        return conn.reply(m.chat, `*Format salah! Contoh :*\n\n	*○ ${usedPrefix + command} on*\n	*○ ${usedPrefix + command} off*`, m)
    }
    switch (text) {
        case "on": case "enable":
            if (db.data.settings[botJid].pconly) return conn.reply(m.chat, `*pconly telah diaktifkan pada bot ini.*`, m)
            await conn.sendPresenceUpdate('composing', m.chat)
            db.data.settings[botJid].pconly = true
            conn.reply(m.chat, `*pconly berhasil diaktifkan pada bot ini*`, m)
            break
        case "off": case "disable":
            if (!db.data.settings[botJid].pconly) return conn.reply(m.chat, `*pconly telah dimatikan pada bot ini.*`, m)
            await conn.sendPresenceUpdate('composing', m.chat)
            db.data.settings[botJid].pconly = false
            conn.reply(m.chat, `*pconly berhasil dimatikan pada bot ini*`, m)
            break
        default:
            await conn.sendPresenceUpdate('composing', m.chat)
            conn.reply(m.chat, `*Format salah! Contoh :*\n\n	*○ ${usedPrefix + command} on*\n	*○ ${usedPrefix + command} off*`, m)
    }
}
handler.owner = true
module.exports = handler
