var handler = m => m

var META_AI_PREFIX = '1313555'
var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var lastNotif = new Map()
var metaCache = new Map()

function normalizeJid(jid) {
    if (!jid || typeof jid !== 'string') return ''
    var at = jid.split('@')
    if (at.length < 2) return jid
    return at[0].split(':')[0] + '@' + at[1]
}

function findParticipant(meta, jid) {
    if (!jid || !meta?.participants) return null
    var norm = normalizeJid(jid)
    var num = jid.split('@')[0].split(':')[0]
    return meta.participants.find(function(p) {
        if (!p) return false
        if (p.id === jid || p.lid === jid || p.jid === jid || p.phoneNumber === jid) return true
        if (norm && (normalizeJid(p.id) === norm || normalizeJid(p.lid || '') === norm || normalizeJid(p.jid || '') === norm || normalizeJid(p.phoneNumber || '') === norm)) return true
        var pnum = (p.id || p.lid || p.phoneNumber || '').split('@')[0].split(':')[0]
        return !!(num && pnum === num)
    }) || null
}

function isOwnerJid(jid) {
    var norm = normalizeJid(jid)
    var ownerNum = String(global.nomorown || '').replace(/\D/g, '')
    if (ownerNum && norm && norm.includes(ownerNum)) return true
    var owners = global.owner || []
    for (var i = 0; i < owners.length; i++) {
        var o = owners[i]
        var oNum = Array.isArray(o) ? (o[0] || '') : o
        oNum = String(oNum).replace(/\D/g, '')
        if (oNum && norm && norm.includes(oNum)) return true
    }
    return false
}

async function getMeta(conn, chat) {
    var cached = metaCache.get(chat)
    if (cached && (Date.now() - cached.at) < META_CACHE_MS) return cached.meta
    try {
        var meta = await conn.groupMetadata(chat)
        metaCache.set(chat, { meta: meta, at: Date.now() })
        return meta
    } catch (e) { return null }
}

handler.all = async function(m) {
    try {
        if (m.isBaileys || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var db = global.db
        var chat = (db?.data?.chats || {})[m.chat] || {}
        if (!chat.antiMetaAI) return

        var meta = await getMeta(this, m.chat)
        if (!meta?.participants) return

        if (chat.antiMetaAI_enabledBy) {
            var enabler = findParticipant(meta, chat.antiMetaAI_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
                chat.antiMetaAI = false
                delete chat.antiMetaAI_enabledBy
                return
            }
        }

        var botRaw = this.user?.id || this.user?.jid || ''
        var botP = findParticipant(meta, botRaw)
        var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'

        // Jalur 1: Stub 27
        if (m.messageStubType === 27) {
            var newMembers = m.messageStubParameters || []
            var rawActor = m.key?.participant || m.key?.participantAlt || m.sender || ''
            var actorP = findParticipant(meta, rawActor)
            var realActorJid = actorP?.id || normalizeJid(rawActor)
            if (!realActorJid) return

            var actorIsAdmin = actorP?.admin === 'admin' || actorP?.admin === 'superadmin'
            if (actorIsAdmin || isOwnerJid(realActorJid)) return

            for (var i = 0; i < newMembers.length; i++) {
                var jid = newMembers[i]
                if (!jid || !jid.startsWith(META_AI_PREFIX)) continue

                try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

                var kickedAI = false, kickedActor = false
                if (isBotAdmin) {
                    var aiP = findParticipant(meta, jid)
                    var realAiJid = aiP?.id || normalizeJid(jid)
                    if (realAiJid) {
                        try { await this.groupParticipantsUpdate(m.chat, [realAiJid], 'remove'); kickedAI = true } catch (e) {}
                    }
                    try { await this.groupParticipantsUpdate(m.chat, [realActorJid], 'remove'); kickedActor = true } catch (e) {}
                }

                var now = Date.now()
                if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
                    lastNotif.set(m.chat, now)
                    var notif = '🚨 *META AI TERDETEKSI!* 🚨\n\n' +
                        'Seseorang mencoba menyusupkan Meta AI ke *' + (meta.subject || 'grup ini') + '*.\n\n' +
                        '👤 *Pelaku:* @' + realActorJid.split('@')[0] + '\n' +
                        '🤖 *Meta AI:* ' + (kickedAI ? 'Dikeluarkan ✅' : 'Gagal ❌') + '\n' +
                        '👢 *Pelaku:* ' + (kickedActor ? 'Dikeluarkan ✅' : 'Gagal ❌') + '\n\n' +
                        FOOTER
                    try { await this.sendMessage(m.chat, { text: notif, mentions: [realActorJid] }) } catch (e) {}
                }
                return
            }
        }

        // Jalur 2: Pesan dari Meta AI
        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''
        var senderNum = (rawSender || '').split('@')[0].split(':')[0]
        if (senderNum.startsWith(META_AI_PREFIX)) {
            try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

            var kickedAI2 = false
            if (isBotAdmin) {
                var aiP2 = findParticipant(meta, rawSender)
                var realAiJid2 = aiP2?.id || normalizeJid(rawSender)
                if (realAiJid2) {
                    try { await this.groupParticipantsUpdate(m.chat, [realAiJid2], 'remove'); kickedAI2 = true } catch (e) {}
                }
            }

            var now2 = Date.now()
            if (!lastNotif.has(m.chat) || (now2 - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
                lastNotif.set(m.chat, now2)
                var notif2 = '🚨 *META AI TERDETEKSI!* 🚨\n\n' +
                    'Pesan dari Meta AI terdeteksi di *' + (meta.subject || 'grup ini') + '*.\n\n' +
                    '🤖 *Meta AI:* ' + (kickedAI2 ? 'Dikeluarkan ✅' : 'Gagal ❌') + '\n' +
                    '🗑️ *Pesan:* Dihapus ✅\n\n' +
                    FOOTER
                try { await this.sendMessage(m.chat, { text: notif2 }) } catch (e) {}
            }
        }
    } catch (e) {
        console.error('[antimetaai] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
