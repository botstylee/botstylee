var handler = m => m

var NOTIF_COOLDOWN = 10 * 1000
var KICK_DELAY_MS = 800
var VERIFY_DELAY_MS = 2500
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var lastNotif = new Map()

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

function isGroupStatus(m) {
    if (!m || !m.chat || !String(m.chat).endsWith('@g.us')) return false
    var base = unwrapMessage(m.message || {})
    if (base.groupStatusMessage || base.groupStatusMessageV2) return true
    for (var k of Object.keys(base)) {
        var part = base[k]
        if (!part || typeof part !== 'object') continue
        if (part.contextInfo?.isGroupStatus === true) return true
        if (part.message && (part.message.groupStatusMessage || part.message.groupStatusMessageV2)) return true
    }
    return false
}

function getSender(m) {
    var base = unwrapMessage(m.message || {})
    var ctxParticipant = ''
    for (var k of Object.keys(base)) {
        var part = base[k]
        if (!part || typeof part !== 'object') continue
        if (part.contextInfo?.participant) { ctxParticipant = part.contextInfo.participant; break }
        if (part.message) {
            for (var kk of Object.keys(part.message)) {
                if (part.message[kk]?.contextInfo?.participant) {
                    ctxParticipant = part.message[kk].contextInfo.participant
                    break
                }
            }
            if (ctxParticipant) break
        }
    }
    return m.key?.participant || m.key?.participantAlt || ctxParticipant || m.sender || ''
}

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

var delay = ms => new Promise(resolve => setTimeout(resolve, ms))

handler.all = async function(m) {
    try {
        if (m.isBaileys || m.fromMe) return
        if (!isGroupStatus(m)) return

        var chat = (global.db?.data?.chats || {})[m.chat] || {}
        if (!chat.antiSwGrup) return

        var meta
        try { meta = await this.groupMetadata(m.chat) } catch (e) { return }
        if (!meta?.participants) return

        var rawSender = getSender(m)
        if (!rawSender) {
            try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}
            return
        }

        var senderP = findParticipant(meta, rawSender)
        var realJid = senderP?.id || normalizeJid(rawSender)

        var isSenderAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
        var ownerNum = String(global.nomorown || '').replace(/\D/g, '')
        var isOwner = !!(ownerNum && realJid.includes(ownerNum))
        var botRaw = this.user?.id || this.user?.jid || ''
        var botNorm = normalizeJid(botRaw)
        var isSelf = !!(botNorm && normalizeJid(realJid) === botNorm)

        if (isSenderAdmin || isOwner || isSelf) return

        var botP = findParticipant(meta, botRaw)
        var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
        if (!isBotAdmin) return

        var deleted = false
        try { await this.sendMessage(m.chat, { delete: m.key }); deleted = true } catch (e) {}

        await delay(KICK_DELAY_MS)
        var kicked = false
        try {
            await this.groupParticipantsUpdate(m.chat, [realJid], 'remove')
            kicked = true
        } catch (e) {}

        await delay(VERIFY_DELAY_MS)
        var verified = kicked
        try {
            var meta2 = await this.groupMetadata(m.chat)
            if (findParticipant(meta2, realJid)) {
                verified = false
                try {
                    await this.groupParticipantsUpdate(m.chat, [realJid], 'remove')
                    verified = true
                    kicked = true
                } catch (e2) {}
            }
        } catch (e) {}

        var now = Date.now()
        if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
            lastNotif.set(m.chat, now)
            var senderNum = realJid.split('@')[0].split(':')[0]
            var notif = `🚨 *STATUS GRUP TERDETEKSI!* 🚨\n\n` +
                `👤 *Pelaku:* @${senderNum}\n` +
                `🗑️ *Pesan:* ${deleted ? 'Dihapus ✅' : 'Gagal ❌'}\n` +
                `⚖️ *Sanksi:* ${verified ? 'Dikeluarkan ✅' : (kicked ? 'Perintah terkirim' : 'Gagal ❌')}\n\n` +
                FOOTER
            try { await this.sendMessage(m.chat, { text: notif, mentions: [realJid] }) } catch (e) {}
        }
    } catch (e) {
        console.error('[antiswgrup] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
