var handler = m => m

var DANGER_EXT = /\.(apk|exe|scr|bat|vbs|jar|msi|cmd|com|pif|reg|hta|wsf|ps1|dll|sys|drv|zip|rar|7z|docm|xlsm|pptm|iso|img|bin|torrent|lnk|chm|mht|svg|html?|js|ws|cpl|inf|ins|msh|msh1|msh2|mshxml|msh1xml|msh2xml|psc1|psc2|sct|shb|shs|u3p|vb|vbe|vxd|wsc|wsf|wsh|xnk)(\?|$|\/)/i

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

handler.all = async function(m) {
    try {
        if (m.isBaileys || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var db = global.db
        var chat = (db?.data?.chats || {})[m.chat] || {}
        if (!chat.antiVirusLink) return

        var meta = await getMeta(this, m.chat)
        if (!meta?.participants) return

        if (chat.antiVirusLink_enabledBy) {
            var enabler = findParticipant(meta, chat.antiVirusLink_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
                chat.antiVirusLink = false
                delete chat.antiVirusLink_enabledBy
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

        var text = m.text || ''
        var isDanger = false
        var dangerReason = ''
        var dangerFile = ''

        if (text) {
            var urlRegex = /https?:\/\/[^\s]+/gi
            var urls = text.match(urlRegex) || []
            for (var i = 0; i < urls.length; i++) {
                var pathOnly = urls[i].split('?')[0].split('#')[0]
                if (DANGER_EXT.test(pathOnly)) {
                    isDanger = true
                    dangerReason = 'link file berbahaya'
                    dangerFile = pathOnly.split('/').pop() || 'file'
                    break
                }
            }
        }

        if (!isDanger) {
            var base = unwrapMessage(m.message || {})
            var docMsg = base.documentMessage || base.documentWithCaptionMessage?.message?.documentMessage
            if (docMsg) {
                var fileName = (docMsg.fileName || docMsg.title || '').toLowerCase()
                var mime = (docMsg.mimetype || '').toLowerCase()
                if (DANGER_EXT.test(fileName) || /application\/(x-msdownload|x-msdos-program|x-bat|x-sh|x-shellscript|javascript|x-javascript)/.test(mime)) {
                    isDanger = true
                    dangerReason = 'dokumen/file berbahaya'
                    dangerFile = docMsg.fileName || docMsg.title || 'file'
                }
            }
        }

        if (!isDanger) return

        try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

        var kicked = false
        if (isBotAdmin) {
            try { await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove'); kicked = true } catch (e) {}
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
            var notif = '🚨 *FILE VIRUS TERDETEKSI!* 🚨\n\n' +
                'Seseorang mengirim ' + dangerReason + ' (' + dangerFile + ') di *' + (meta.subject || 'grup ini') + '*.\n\n' +
                '👤 *Pelaku:* @' + realSenderJid.split('@')[0] + '\n' +
                '📁 *File:* ' + dangerFile + '\n' +
                '🗑️ *Pesan:* Dihapus ✅\n' +
                '👢 *Sanksi:* ' + (kicked ? 'Dikeluarkan ✅' : 'Gagal ❌') + '\n\n' +
                FOOTER
            try { await this.sendMessage(m.chat, { text: notif, mentions: [realSenderJid] }) } catch (e) {}
        }
    } catch (e) {
        console.error('[antiviruslink] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
