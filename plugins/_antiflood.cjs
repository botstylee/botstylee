var handler = m => m

var CONFIG = {
    MAX_MESSAGES: 5,
    TIME_WINDOW: 4000,
    WARN_DELETE_DELAY: 5000,
    CLEANUP_INTERVAL: 60000,
    FLOOD_KICK_THRESHOLD: 3
}

var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var floodMap = new Map()
var lastNotif = new Map()
var metaCache = new Map()

setInterval(function() {
    var now = Date.now()
    for (var entry of floodMap) {
        var key = entry[0], v = entry[1]
        if (now - v.first > CONFIG.TIME_WINDOW * 3) floodMap.delete(key)
    }
}, CONFIG.CLEANUP_INTERVAL).unref()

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
        if (m.isBaileys || !m.message || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var db = global.db
        var chat = (db?.data?.chats || {})[m.chat] || {}
        if (!chat.antiFlood) return

        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''
        var meta = await getMeta(this, m.chat)
        if (!meta?.participants) return

        var senderP = findParticipant(meta, rawSender)
        var realSenderJid = senderP?.id || normalizeJid(rawSender)
        if (!realSenderJid) return

        var isAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
        if (isAdmin || isOwnerJid(realSenderJid)) return

        var botRaw = this.user?.id || this.user?.jid || ''
        var botP = findParticipant(meta, botRaw)
        var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'

        // Jika bot bukan admin, jangan proses (tidak bisa kick)
        if (!isBotAdmin) return

        var key = m.chat + ':' + realSenderJid
        var now = Date.now()

        var entry = floodMap.get(key)
        if (!entry || (now - entry.first) > CONFIG.TIME_WINDOW) {
            entry = { count: 0, first: now, warned: false, kickCount: 0 }
        }
        entry.count++
        floodMap.set(key, entry)

        if (entry.count > CONFIG.MAX_MESSAGES) {
            try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

            if (!entry.warned) {
                entry.warned = true
                var nowW = Date.now()
                if (!lastNotif.has(m.chat) || (nowW - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
                    lastNotif.set(m.chat, nowW)
                    var warnText = '⚠️ *PERINGATAN SPAM* ⚠️\n\n' +
                        '@' + realSenderJid.split('@')[0] + ', kamu terdeteksi mengirim pesan terlalu cepat di *' + (meta.subject || 'grup ini') + '*. Mohon pelan sedikit ya! 😅\n\n' +
                        '🗑️ *Pesan:* Dihapus ✅\n' +
                        '📊 *Pesan terkirim:* ' + entry.count + ' dalam ' + (CONFIG.TIME_WINDOW / 1000) + ' detik\n' +
                        '⚠️ *Batas ' + CONFIG.FLOOD_KICK_THRESHOLD + 'x peringatan = KICK!*\n\n' +
                        FOOTER
                    var warnMsg = null
                    try { warnMsg = await this.sendMessage(m.chat, { text: warnText, mentions: [realSenderJid] }) } catch (e) {}
                    if (warnMsg) {
                        setTimeout(async () => {
                            try { await this.sendMessage(m.chat, { delete: warnMsg.key }) } catch (e) {}
                        }, CONFIG.WARN_DELETE_DELAY)
                    }
                }
            }

            entry.kickCount = (entry.kickCount || 0) + 1
            if (entry.kickCount >= CONFIG.FLOOD_KICK_THRESHOLD) {
                try {
                    await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove')
                } catch (e) {}

                await new Promise(r => setTimeout(r, 2500))
                try {
                    var meta2 = await this.groupMetadata(m.chat)
                    if (findParticipant(meta2, realSenderJid)) {
                        await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove')
                    }
                } catch (e) {}

                floodMap.delete(key)

                var nowK = Date.now()
                if (!lastNotif.has(m.chat) || (nowK - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
                    lastNotif.set(m.chat, nowK)
                    var kickNotif = '🚨 *SPAM BERLEBIHAN — KICK!* 🚨\n\n' +
                        '@' + realSenderJid.split('@')[0] + ' telah dikeluarkan dari *' + (meta.subject || 'grup ini') + '* karena spam.\n\n' +
                        FOOTER
                    try { await this.sendMessage(m.chat, { text: kickNotif, mentions: [realSenderJid] }) } catch (e) {}
                }
            }

            entry.count = 0
            entry.first = now
        }
    } catch (e) {
        console.error('[antiflood] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
