var handler = m => m

var WHITELIST = [
    'google.com', 'youtube.com', 'github.com', 'whatsapp.com',
    'facebook.com', 'instagram.com', 'tiktok.com', 'twitter.com',
    'x.com', 'chat.whatsapp.com', 'wa.me', 'telegra.ph', 'cdn.whatsapp.net',
    'wikipedia.org', 'amazon.com', 'microsoft.com', 'apple.com',
    'netflix.com', 'spotify.com', 'linkedin.com', 'reddit.com'
]

var SHORTENER = /bit\.ly|tinyurl|shorturl|rebrand\.ly|cutt\.ly|s\.id|is\.gd|v\.gd|t\.co|goo\.gl|ow\.ly|buff\.ly|tiny\.cc|shorte\.st|adf\.ly|bc\.vc|soo\.gd|po\.st|lnk\.sk|qr\.ae|sh\.st|viid\.me|ad7\.biz|j\.gs|q\.gs|gestyy\.com|wyms\.com|shink\.me|clk\.sh|cllk\.me|oko\.sh/i

var PHISHING_TEXT = /free\s*gift|hadiah\s*gratis|klaim\s*sekarang|login\s*whatsapp|verifikasi\s*akun|konfirmasi\s*identitas|akun\s*anda\s*diblokir|selamat\s*anda\s*menang|bantu\s*klik\s*link|klik\s*di\s*sini|gratis\s*terbatas|promo\s*terbatas|saldo\s*gratis|pulsa\s*gratis|kuota\s*gratis|vaksin\s*gratis|bpjs\s*gratis|bansos\s*gratis|phishing|scam|penipuan/i

var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var WARN_MAX = 3
var WARN_TTL = 60 * 60 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var lastNotif = new Map()
var metaCache = new Map()
var warnMap = new Map()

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

function incWarn(chat, sender) {
    var key = chat + ':' + sender
    var now = Date.now()
    var entry = warnMap.get(key)
    if (!entry || (now - entry.first) > WARN_TTL) entry = { count: 0, first: now }
    entry.count++
    warnMap.set(key, entry)
    return entry.count
}

handler.all = async function(m) {
    try {
        if (m.isBaileys || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var db = global.db
        var chat = (db?.data?.chats || {})[m.chat] || {}
        if (!chat.antiPhishing) return

        var meta = await getMeta(this, m.chat)
        if (!meta?.participants) return

        if (chat.antiPhishing_enabledBy) {
            var enabler = findParticipant(meta, chat.antiPhishing_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
                chat.antiPhishing = false
                delete chat.antiPhishing_enabledBy
                return
            }
        }

        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''
        var senderP = findParticipant(meta, rawSender)
        var realSenderJid = senderP?.id || normalizeJid(rawSender)
        if (!realSenderJid) return

        var isAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
        if (isAdmin || isOwnerJid(realSenderJid)) return

        var text = m.text || ''
        if (!text) return

        var botRaw = this.user?.id || this.user?.jid || ''
        var botP = findParticipant(meta, botRaw)
        var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'

        if (PHISHING_TEXT.test(text)) {
            try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}
            var kicked1 = false
            if (isBotAdmin) {
                try { await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove'); kicked1 = true } catch (e) {}
                if (kicked1) {
                    await new Promise(r => setTimeout(r, 2500))
                    try {
                        var meta2 = await this.groupMetadata(m.chat)
                        if (findParticipant(meta2, realSenderJid)) {
                            await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove')
                        }
                    } catch (e) {}
                }
            }
            var now1 = Date.now()
            if (!lastNotif.has(m.chat) || (now1 - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
                lastNotif.set(m.chat, now1)
                var n1 = '🚨 *PHISHING TERDETEKSI!* 🚨\n\n' +
                    'Pesan berpola penipuan di *' + (meta.subject || 'grup ini') + '*.\n\n' +
                    '👤 *Pelaku:* @' + realSenderJid.split('@')[0] + '\n' +
                    '🗑️ *Pesan:* Dihapus ✅\n' +
                    '👢 *Sanksi:* ' + (kicked1 ? 'Dikeluarkan ✅' : 'Gagal ❌') + '\n\n' +
                    FOOTER
                try { await this.sendMessage(m.chat, { text: n1, mentions: [realSenderJid] }) } catch (e) {}
            }
            return
        }

        var urlRegex = /https?:\/\/[^\s]+/gi
        var urls = text.match(urlRegex) || []
        for (var i = 0; i < urls.length; i++) {
            var url = urls[i]
            var pathOnly = url.split('?')[0].split('#')[0]
            var domain = pathOnly.replace(/https?:\/\//, '').split('/')[0].toLowerCase()

            var isDanger = false
            var reason = ''

            if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(domain)) { isDanger = true; reason = 'IP mentah' }
            else if (/xn--/.test(domain)) { isDanger = true; reason = 'punycode' }
            else if (SHORTENER.test(domain)) { isDanger = true; reason = 'URL shortener' }
            else if (/verif|login|auth|account|secure|update|confirm|hadiah|gratis|gift|prize|winner|lucky|claim|bonus/i.test(domain)) {
                var isWhitelisted = WHITELIST.some(function(w) { return domain === w || domain.endsWith('.' + w) })
                if (!isWhitelisted) { isDanger = true; reason = 'domain phishing' }
            } else {
                var isWhitelisted2 = WHITELIST.some(function(w) { return domain === w || domain.endsWith('.' + w) })
                if (!isWhitelisted2) {
                    var warnCount = incWarn(m.chat, realSenderJid)
                    try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

                    if (warnCount >= WARN_MAX && isBotAdmin) {
                        try { await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove') } catch (e) {}
                        var nKick = '🚨 *LINK MENCURIGAKAN — KICK!* 🚨\n\n' +
                            '@' + realSenderJid.split('@')[0] + ' dikeluarkan setelah ' + WARN_MAX + 'x peringatan.\n\n' +
                            FOOTER
                        try { await this.sendMessage(m.chat, { text: nKick, mentions: [realSenderJid] }) } catch (e) {}
                        return
                    }

                    var nowW = Date.now()
                    if (!lastNotif.has(m.chat) || (nowW - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
                        lastNotif.set(m.chat, nowW)
                        var nWarn = '⚠️ *LINK MENCURIGAKAN* ⚠️\n\n' +
                            '@' + realSenderJid.split('@')[0] + ', link tidak dikenal.\n\n' +
                            '🔗 *Domain:* ' + domain + '\n' +
                            '📊 *Peringatan:* ' + warnCount + '/' + WARN_MAX + '\n\n' +
                            FOOTER
                        try { await this.sendMessage(m.chat, { text: nWarn, mentions: [realSenderJid] }) } catch (e) {}
                    }
                    return
                }
            }

            if (isDanger) {
                try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}
                var kicked2 = false
                if (isBotAdmin) {
                    try { await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove'); kicked2 = true } catch (e) {}
                }
                var now2 = Date.now()
                if (!lastNotif.has(m.chat) || (now2 - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
                    lastNotif.set(m.chat, now2)
                    var n2 = '🚨 *LINK BERBAHAYA!* 🚨\n\n' +
                        'Link dengan ' + reason + ' di *' + (meta.subject || 'grup ini') + '*.\n\n' +
                        '👤 *Pelaku:* @' + realSenderJid.split('@')[0] + '\n' +
                        '🔗 *Link:* ' + domain + '\n' +
                        '👢 *Sanksi:* ' + (kicked2 ? 'Dikeluarkan ✅' : 'Gagal ❌') + '\n\n' +
                        FOOTER
                    try { await this.sendMessage(m.chat, { text: n2, mentions: [realSenderJid] }) } catch (e) {}
                }
                return
            }
        }
    } catch (e) {
        console.error('[antiphishing] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
