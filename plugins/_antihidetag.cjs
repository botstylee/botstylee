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

function unwrapMessage(raw) {
    var curr = raw, depth = 0
    while (curr && typeof curr === 'object' && depth < 6) {
        depth++
        if (curr.ephemeralMessage?.message) { curr = curr.ephemeralMessage.message; continue }
        if (curr.viewOnceMessage?.message) { curr = curr.viewOnceMessage.message; continue }
        if (curr.viewOnceMessageV2?.message) { curr = curr.viewOnceMessageV2.message; continue }
        if (curr.viewOnceMessageV2Extension?.message) { curr = curr.viewOnceMessageV2Extension.message; continue }
        if (curr.documentWithCaptionMessage?.message) { curr = curr.documentWithCaptionMessage.message; continue }
        if (curr.editedMessage?.message) { curr = curr.editedMessage.message; continue }
        break
    }
    return curr || {}
}

function getAllMentions(m) {
    var mentions = m.mentionedJid || []
    var base = unwrapMessage(m.message || {})
    for (var k of Object.keys(base)) {
        var part = base[k]
        if (!part || typeof part !== 'object') continue
        var ctxMentions = part.contextInfo?.mentionedJid || []
        if (ctxMentions.length > mentions.length) mentions = ctxMentions
        if (part.message) {
            for (var kk of Object.keys(part.message)) {
                var p2 = part.message[kk]
                if (p2?.contextInfo?.mentionedJid && p2.contextInfo.mentionedJid.length > mentions.length) {
                    mentions = p2.contextInfo.mentionedJid
                }
            }
        }
    }
    return mentions
}

handler.all = async function(m) {
    try {
        if (m.isBaileys || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var db = global.db
        var chat = (db?.data?.chats || {})[m.chat] || {}
        if (!chat.antiHidetag) return

        var mentions = getAllMentions(m)
        var text = m.text || ''

        var meta = await getMeta(this, m.chat)
        if (!meta?.participants) return

        var memberCount = meta.participants.length
        var isHidetag = false
        if (mentions.length >= 10 && !text.includes('@')) isHidetag = true
        if (!isHidetag && memberCount > 0 && mentions.length >= 5 && mentions.length >= Math.floor(memberCount * 0.3) && !text.includes('@')) isHidetag = true
        if (!isHidetag) return

        if (chat.antiHidetag_enabledBy) {
            var enabler = findParticipant(meta, chat.antiHidetag_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
                chat.antiHidetag = false
                delete chat.antiHidetag_enabledBy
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

        try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

        var kicked = false
        if (isBotAdmin) {
            try {
                await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove')
                kicked = true
            } catch (e) {}
            if (kicked) {
                await new Promise(r => setTimeout(r, 2500))
                try {
                    var meta3 = await this.groupMetadata(m.chat)
                    if (findParticipant(meta3, realSenderJid)) {
                        await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove')
                    }
                } catch (e) {}
            }
        }

        var now = Date.now()
        if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
            lastNotif.set(m.chat, now)
            var notif = '🚨 *HIDETAG TERDETEKSI!* 🚨\n\n' +
                'Seseorang mencoba men-tag semua anggota *' + (meta.subject || 'grup ini') + '* secara diam-diam.\n\n' +
                '👤 *Pelaku:* @' + realSenderJid.split('@')[0] + '\n' +
                '👥 *Jumlah tag:* ' + mentions.length + ' anggota\n' +
                '🗑️ *Pesan:* Dihapus ✅\n' +
                '👢 *Sanksi:* ' + (kicked ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n\n' +
                FOOTER
            try { await this.sendMessage(m.chat, { text: notif, mentions: [realSenderJid] }) } catch (e) {}
        }
    } catch (e) {
        console.error('[antihidetag] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
