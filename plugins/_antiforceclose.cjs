var handler = m => m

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

function isCrashPayload(msg) {
    if (!msg) return false
    var depth = 0, cur = msg
    while (cur && typeof cur === 'object' && depth < 60) {
        var keys = Object.keys(cur)
        if (keys.length === 1 && keys[0].endsWith('Message')) {
            cur = cur[keys[0]]
            depth++
        } else break
    }
    if (depth >= 8) return true
    if (msg.protocolMessage?.placeholderResendMessage) return true
    var ctx = msg.messageContextInfo
    if (ctx?.deviceListMetadata) {
        var dlm = ctx.deviceListMetadata
        if ((dlm.senderKeyHash?.length || 0) > 100) return true
        if ((dlm.recipientKeyHash?.length || 0) > 100) return true
    }
    var text = ''
    for (var k of Object.keys(msg)) {
        var part = msg[k]
        if (part && typeof part === 'object') {
            if (typeof part.caption === 'string') text = part.caption
            else if (typeof part.text === 'string') text = part.text
            else if (typeof part.content === 'string') text = part.content
        }
        if (text) break
    }
    if (text) {
        var rtlCount = (text.match(/[\u202A-\u202E\u200B-\u200F\u2066-\u2069]/g) || []).length
        if (rtlCount > 50) return true
        if (text.length > 20000) return true
    }
    for (var k2 of Object.keys(msg)) {
        var part2 = msg[k2]
        if (part2 && typeof part2 === 'object' && part2.contextInfo?.mentionedJid) {
            if (part2.contextInfo.mentionedJid.length > 100) return true
        }
    }
    return false
}

handler.all = async function(m) {
    try {
        if (m.isBaileys || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var db = global.db
        var chat = (db?.data?.chats || {})[m.chat] || {}
        if (!chat.antiForceClose) return

        if (!isCrashPayload(m.message)) return

        var meta = await getMeta(this, m.chat)
        if (!meta?.participants) return

        if (chat.antiForceClose_enabledBy) {
            var enabler = findParticipant(meta, chat.antiForceClose_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
                chat.antiForceClose = false
                delete chat.antiForceClose_enabledBy
                return
            }
        }

        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''
        var senderP = findParticipant(meta, rawSender)
        var realSenderJid = senderP?.id || normalizeJid(rawSender)
        if (!realSenderJid) return

        var isAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
        if (isAdmin || isOwnerJid(realSenderJid)) return

        var botRaw = this.user?.id || this.user?.jid || ''
        var botP = findParticipant(meta, botRaw)
        var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'

        // Hapus selalu
        var deleted = false
        try { await this.sendMessage(m.chat, { delete: m.key }); deleted = true } catch (e) {}

        // Kick hanya jika bot admin
        var kicked = false
        if (isBotAdmin) {
            try {
                await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove')
                kicked = true
            } catch (e) {}
            if (kicked) {
                await new Promise(r => setTimeout(r, 2500))
                try {
                    var meta2 = await this.groupMetadata(m.chat)
                    if (findParticipant(meta2, realSenderJid)) {
                        await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove')
                    }
                } catch (e) {}
            }
        }

        var now = Date.now()
        if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
            lastNotif.set(m.chat, now)
            var notif = '🚨 *CRASH PAYLOAD TERDETEKSI!* 🚨\n\n' +
                'Pesan berbahaya terdeteksi di *' + (meta.subject || 'grup ini') + '*.\n\n' +
                '👤 *Pelaku:* @' + realSenderJid.split('@')[0] + '\n' +
                '🗑️ *Pesan:* ' + (deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌') + '\n' +
                '👢 *Sanksi:* ' + (kicked ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n\n' +
                FOOTER
            try { await this.sendMessage(m.chat, { text: notif, mentions: [realSenderJid] }) } catch (e) {}
        }
    } catch (e) {
        console.error('[antiforceclose] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
