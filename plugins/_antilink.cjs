var handler = m => m

var ALLOW_OWN_GROUP_LINK = false
var NOTIF_COOLDOWN = 10 * 1000
var linkRegex = /(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{10,})/gi

var lastNotif = new Map()
var ownCodeCache = new Map()
var OWN_CODE_TTL = 5 * 60 * 1000

async function getOwnGroupCode(conn, chat) {
    var cached = ownCodeCache.get(chat)
    if (cached && (Date.now() - cached.at) < OWN_CODE_TTL) return cached.code
    try {
        var code = await conn.groupInviteCode(chat)
        ownCodeCache.set(chat, { code, at: Date.now() })
        return code
    } catch (e) { return null }
}

function normalizeJid(jid) {
    if (!jid || typeof jid !== 'string') return ''
    var parts = jid.split('@')
    if (parts.length < 2) return jid
    return parts[0].split(':')[0] + '@' + parts[1]
}

handler.before = async function(m, { conn, isAdmin, isBotAdmin, isOwner, participants, groupMetadata }) {
    try {
        if (m.isBaileys && m.fromMe) return true
        if (!m.isGroup) return false

        var chat = db.data.chats[m.chat] || {}
        if (!chat.antiLink) return true

        var text = m.text || ''
        var found = text.match(linkRegex)
        linkRegex.lastIndex = 0
        if (!found || !found.length) return true

        if (ALLOW_OWN_GROUP_LINK) {
            var ownCode = await getOwnGroupCode(conn, m.chat)
            if (ownCode && found.every(u => u.includes('/' + ownCode))) return true
        }

        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''
        var sender = normalizeJid(rawSender)
        if (!sender) return true

        var plist = Array.isArray(participants) && participants.length ? participants : ((groupMetadata && groupMetadata.participants) || [])
        var senderP = plist.find(p => normalizeJid(p.id || p.lid || p.phoneNumber || '') === sender || normalizeJid(p.id || '') === sender)
        var kickTarget = senderP?.id || sender

        if (chat.antiLink_enabledBy) {
            var enabler = plist.find(p => normalizeJid(p.id || '') === normalizeJid(chat.antiLink_enabledBy))
            var enablerIsAdmin = enabler && (enabler.admin === 'admin' || enabler.admin === 'superadmin')
            if (!enablerIsAdmin && !isOwner) {
                chat.antiLink = false
                delete chat.antiLink_enabledBy
                return true
            }
        }

        var senderIsAdmin = isAdmin || (senderP && (senderP.admin === 'admin' || senderP.admin === 'superadmin'))
        var botJid = normalizeJid((conn.user && (conn.user.id || conn.user.jid)) || '')
        if (senderIsAdmin || isOwner || (botJid && sender === botJid)) return true

        var botIsAdmin = isBotAdmin
        if (typeof botIsAdmin === 'undefined') {
            var botP = plist.find(p => normalizeJid(p.id || '') === botJid)
            botIsAdmin = !!(botP && (botP.admin === 'admin' || botP.admin === 'superadmin'))
        }
        if (!botIsAdmin) return true

        try { await conn.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

        var kicked = false
        try {
            await conn.groupParticipantsUpdate(m.chat, [kickTarget], 'remove')
            kicked = true
        } catch (e) {}

        if (kicked) {
            await new Promise(r => setTimeout(r, 2500))
            try {
                var meta2 = await conn.groupMetadata(m.chat)
                var still = meta2.participants.find(p => normalizeJid(p.id || '') === normalizeJid(kickTarget))
                if (still) await conn.groupParticipantsUpdate(m.chat, [kickTarget], 'remove')
            } catch (e) {}
        }

        var now = Date.now()
        if (!lastNotif.has(sender) || (now - lastNotif.get(sender)) > NOTIF_COOLDOWN) {
            lastNotif.set(sender, now)
            var groupName = (groupMetadata && groupMetadata.subject) || 'grup ini'
            var notif = `🚫 *LINK GRUP TERDETEKSI* 🚫\n\n` +
                `👤 Pengirim: @${sender.split('@')[0]}\n` +
                `📛 Alasan: Mengirim link grup WhatsApp di *${groupName}*\n` +
                `🗑️ Pesan: Dihapus ✅\n` +
                `👢 Kick: ${kicked ? 'Berhasil ✅' : 'Gagal ❌'}\n\n` +
                `_Fitur keamanan oleh Benniismael_`
            try { await conn.sendMessage(m.chat, { text: notif, mentions: [kickTarget] }) } catch (e) {}
        }

        return true
    } catch (e) {
        console.error('[antilink] error:', e)
        return true
    }
}

handler.group = true
module.exports = handler
