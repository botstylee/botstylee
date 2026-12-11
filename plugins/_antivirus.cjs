var handler = m => m

var CONFIG = {
    maxTextLength: 2000,
    maxMentions: 20,
    maxNestedDepth: 6,
    maxNullBytes: 2,
    burstWindowMs: 10000,
    burstThreshold: 3,
    autoKick: true,
    autoBlock: false,
    notifyOwner: true
}

var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var burstMap = new Map()
var lastNotif = new Map()
var metaCache = new Map()

setInterval(function() {
    var now = Date.now()
    for (var entry of burstMap) {
        if (now - entry[1].first > CONFIG.burstWindowMs * 3) burstMap.delete(entry[0])
    }
}, 60000).unref()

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

function analyzePayload(m) {
    var msg = m.message
    if (!msg) return null
    if (m.text && m.text.length >= CONFIG.maxTextLength) return { reason: 'text_overflow', severity: 'high' }
    if (m.text) {
        var ctrl = (m.text.match(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g) || []).length
        if (ctrl >= CONFIG.maxNullBytes) return { reason: 'control_char', severity: 'critical' }
    }
    if ((m.mentionedJid?.length || 0) >= CONFIG.maxMentions) return { reason: 'mass_mention', severity: 'high' }
    var depth = 0, cur = msg
    while (cur && typeof cur === 'object' && depth < 60) {
        var keys = Object.keys(cur)
        if (keys.length === 1 && keys[0].endsWith('Message')) { cur = cur[keys[0]]; depth++ } else break
    }
    if (depth >= CONFIG.maxNestedDepth) return { reason: 'deep_nesting', severity: 'critical' }
    if (msg.protocolMessage?.placeholderResendMessage) return { reason: 'protocol_spoofing', severity: 'critical' }
    return null
}

function checkBurst(sender) {
    var now = Date.now()
    var entry = burstMap.get(sender) || { count: 0, first: now }
    if (now - entry.first > CONFIG.burstWindowMs) { entry.count = 0; entry.first = now }
    entry.count++
    burstMap.set(sender, entry)
    return entry.count >= CONFIG.burstThreshold
}

handler.all = async function(m) {
    try {
        if (m.key?.fromMe || !m.message) return

        var det = analyzePayload(m)
        if (!det) return
        var isBurst = checkBurst(m.sender)

        var isGroup = m.chat && String(m.chat).endsWith('@g.us')
        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''

        var deleted = false
        try { await this.sendMessage(m.chat, { delete: m.key }); deleted = true } catch (e) {}

        var isSenderAdmin = false
        var isBotAdmin = false
        var meta = null
        var groupName = 'chat'
        var realSenderJid = normalizeJid(rawSender)

        if (isGroup) {
            meta = await getMeta(this, m.chat)
            if (meta?.participants) {
                var p = findParticipant(meta, rawSender)
                realSenderJid = p?.id || realSenderJid
                isSenderAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
                groupName = meta.subject || 'grup ini'
                var botRaw = this.user?.id || this.user?.jid || ''
                var botP = findParticipant(meta, botRaw)
                isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
            }
        }

        if (isSenderAdmin || isOwnerJid(realSenderJid)) return

        var kicked = false
        if (isGroup && CONFIG.autoKick && realSenderJid && isBotAdmin) {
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
        if (isGroup && (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN)) {
            lastNotif.set(m.chat, now)
            var notif = '🛡️ *ANTIVIRUS* 🛡️\n\n' +
                'Pesan berbahaya di *' + groupName + '*.\n\n' +
                '👤 *Pelaku:* @' + realSenderJid.split('@')[0] + '\n' +
                '🔍 *Ancaman:* ' + det.reason + '\n' +
                '🗑️ *Pesan:* ' + (deleted ? 'Dihapus ✅' : 'Gagal ❌') + '\n' +
                '👢 *Sanksi:* ' + (kicked ? 'Dikeluarkan ✅' : 'Gagal ❌') + '\n\n' +
                FOOTER
            try { await this.sendMessage(m.chat, { text: notif, mentions: [realSenderJid] }) } catch (e) {}
        }
    } catch (e) {
        console.error('[antivirus] Error:', e?.message || e)
    }
}

module.exports = handler
