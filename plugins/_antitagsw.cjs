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

handler.all = async function(m) {
    try {
        if (m.isBaileys || m.fromMe) return

        var db = global.db
        var isFromStatus = m.chat === 'status@broadcast' || m.key?.remoteJid === 'status@broadcast'
        if (!isFromStatus) return

        var mentions = m.mentionedJid || []
        if (!mentions.length) return

        var groupMentions = mentions.filter(function(j) { return j.endsWith('@g.us') })
        if (!groupMentions.length) return

        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''
        if (!rawSender) return
        if (isOwnerJid(rawSender)) return

        for (var gi = 0; gi < groupMentions.length; gi++) {
            var groupJid = groupMentions[gi]
            try {
                var chatG = (db?.data?.chats || {})[groupJid] || {}
                if (!chatG.antiTagSW) continue

                var meta = await getMeta(this, groupJid)
                if (!meta?.participants) continue

                if (chatG.antiTagSW_enabledBy) {
                    var enabler = findParticipant(meta, chatG.antiTagSW_enabledBy)
                    var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
                    if (!enablerIsAdmin && !isOwnerJid(rawSender)) {
                        chatG.antiTagSW = false
                        delete chatG.antiTagSW_enabledBy
                        continue
                    }
                }

                var senderP = findParticipant(meta, rawSender)
                var senderIsAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
                if (senderIsAdmin) continue

                var deleted = false
                try { await this.sendMessage(groupJid, { delete: m.key }); deleted = true } catch (e) {}

                var now = Date.now()
                if (!lastNotif.has(groupJid) || (now - lastNotif.get(groupJid)) > NOTIF_COOLDOWN) {
                    lastNotif.set(groupJid, now)
                    var notif = '⚠️ *TAG STATUS TERDETEKSI* ⚠️\n\n' +
                        '@' + rawSender.split('@')[0] + ', kamu men-tag grup *' + (meta.subject || 'ini') + '* di status WhatsApp kamu.\n\n' +
                        '🗑️ *Status:* ' + (deleted ? 'Dihapus ✅' : 'Gagal ❌') + '\n\n' +
                        FOOTER
                    var warnMsg = null
                    try { warnMsg = await this.sendMessage(groupJid, { text: notif, mentions: [rawSender] }) } catch (e) {}
                    if (warnMsg) {
                        setTimeout(async () => {
                            try { await this.sendMessage(groupJid, { delete: warnMsg.key }) } catch (e) {}
                        }, 8000)
                    }
                }
            } catch (e) {}
        }
    } catch (e) {
        console.error('[antitagsw] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
