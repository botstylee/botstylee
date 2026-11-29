// plugins/_afk.cjs
// Fitur: AFK handler (notifikasi dengan cooldown, anti-spam)

// Cooldown notifikasi per user AFK (5 menit)
var cooldownNotif = 5 * 60 * 1000
var lastNotif = {}

var before = async (m, { conn }) => {
    try {
        var db = global.db || require('../lib/database.js').default
        if (!db?.data?.users) return true

        // Kumpulkan JID yang di-mention atau di-reply
        var afk = [...new Set([
            ...(m.mentionedJid || []),
            ...(m.quoted ? [m.quoted.sender] : [])
        ])]

        for (var jid of afk) {
            var is_user = db.data.users[jid]
            if (!is_user) continue

            var afkTime = is_user.afk
            if (!afkTime || afkTime < 0) continue

            var reason = is_user.afkReason || ''
            var duration = (Date.now() - afkTime).toTimeString()

            // Cek cooldown per user AFK
            var now = Date.now()
            var last = lastNotif[jid] || 0
            if (now - last < cooldownNotif) continue // skip kalau masih cooldown

            // Update lastNotif
            lastNotif[jid] = now

            // Kirim notifikasi ke chat (tempat mention terjadi)
            if (!m.fromMe) {
                try {
                    await conn.reply(m.chat, `*Away From Keyboard* : @${jid.split('@')[0]}\n• *Reason* : ${reason || '-'}\n• *During* : [ ${duration} ]`, m, {
                        mentions: [jid]
                    })
                } catch (e) {
                    console.error('[afk] Gagal kirim ke chat:', e.message)
                }

                // Kirim notifikasi ke private user AFK (TANPA forward)
                try {
                    var groupName = m.isGroup
                        ? (await conn.groupMetadata(m.chat)).subject
                        : 'Private Chat'

                    await conn.reply(jid, `Someone from *${groupName}* tagged or mentioned you.\n\n• *Sender* : @${m.sender.split('@')[0]}`, m, {
                        mentions: [m.sender]
                    })
                    // copyNForward DIHAPUS untuk mencegah spam
                } catch (e) {
                    console.error('[afk] Gagal kirim ke private', jid, ':', e.message)
                }
            }
        }
    } catch (e) {
        console.error('[afk] Error:', e)
        try {
            var owner = global.nomorown || (global.owner?.[0]?.[0])
            if (owner) {
                await conn.reply(owner + '@s.whatsapp.net', 'AFK handler error: ' + e.message, m)
            }
        } catch {}
    }
    return true
}

module.exports = { before }
