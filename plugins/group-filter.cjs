var handler = async (m, {
    conn,
    text,
    usedPrefix,
    command,
    participants,
    isBotAdmin
}) => {
    if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}

    if (!text) {
        await conn.sendPresenceUpdate('composing', m.chat)
        return conn.reply(
            m.chat,
            `*Format salah! Contoh :*\n\n\t*○ ${usedPrefix + command} on*\n\t*○ ${usedPrefix + command} off*`,
            m
        )
    }

    // ✅ PERBAIKAN: cek bot admin pakai metadata langsung, bukan isBotAdmin dari handler
    var meta = await conn.groupMetadata(m.chat).catch(() => null)
    var botIds = [conn.user?.jid, conn.user?.id, conn.user?.lid].filter(Boolean)
    var botIsAdmin = false
    if (meta?.participants) {
        botIsAdmin = botIds.some(bid => {
            var bnum = String(bid).split('@')[0].split(':')[0].replace(/\D/g, '')
            return meta.participants.some(p => {
                if (!p) return false
                var pnum = String(p.id || '').split('@')[0].split(':')[0].replace(/\D/g, '')
                var lnum = p.lid ? String(p.lid).split('@')[0].split(':')[0].replace(/\D/g, '') : ''
                var phnum = p.phoneNumber ? String(p.phoneNumber).split('@')[0].split(':')[0].replace(/\D/g, '') : ''
                return pnum === bnum || lnum === bnum || phnum === bnum
            })
        })
    }
    if (!botIsAdmin) {
        return conn.reply(m.chat, '*Bot bukan admin!* Jadikan bot admin terlebih dahulu.', m)
    }

    switch (text.toLowerCase()) {
        case "on":
        case "enable":
            var cek = db.data.chats[m.chat].antiToxic
            if (cek) return conn.reply(m.chat, `*Filter telah aktif pada grup ini.*`, m)
            await conn.sendPresenceUpdate('composing', m.chat)
            db.data.chats[m.chat].antiToxic = true
            await conn.reply(m.chat, `*Filter berhasil diaktifkan.*`, m)
            break
        case "off":
        case "disable":
            var ce = db.data.chats[m.chat].antiToxic
            if (!ce) return conn.reply(m.chat, `*Filter belum aktif pada grup ini.*`, m)
            await conn.sendPresenceUpdate('composing', m.chat)
            db.data.chats[m.chat].antiToxic = false
            await conn.reply(m.chat, `*Filter berhasil dimatikan.*`, m)
            break
        default:
            await conn.sendPresenceUpdate('composing', m.chat)
            return conn.reply(
                m.chat,
                `*Format salah! Contoh :*\n\n\t*○ ${usedPrefix + command} on*\n\t*○ ${usedPrefix + command} off*`,
                m
            )
    }
}

handler.help = ['filter'].map(v => v + ' [on/off]')
handler.tags = ['group', 'admin']
handler.command = /^(filter)$/i

handler.group = true
handler.admin = true
handler.botAdmin = true

module.exports = handler
