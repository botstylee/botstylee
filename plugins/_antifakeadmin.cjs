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

var fakeAdminPattern = /^(\*{0,2})(admin|owner|moderator|mod|superadmin|founder|pengumuman|system|bot\s*admin|co[-_ ]?admin)(\*{0,2})\s*[:|\-–—►▶]/i

handler.all = async function(m) {
    try {
        if (m.isBaileys || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var db = global.db
        var chat = (db?.data?.chats || {})[m.chat] || {}
        if (!chat.antiFakeAdmin) return

        var text = m.text || ''
        if (!text || !fakeAdminPattern.test(text)) return

        var meta = await getMeta(this, m.chat)
        if (!meta?.participants) return

        // Guard: enabler harus admin
        if (chat.antiFakeAdmin_enabledBy) {
            var enabler = findParticipant(meta, chat.antiFakeAdmin_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
                chat.antiFakeAdmin = false
                delete chat.antiFakeAdmin_enabledBy
                return
            }
        }

        // Sender resolution: prioritaskan participantAlt (PN) jika ada
        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''
        var senderP = findParticipant(meta, rawSender)
        var realSenderJid = senderP?.id || normalizeJid(rawSender)

        if (!realSenderJid) return

        var isAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
        if (isAdmin || isOwnerJid(realSenderJid)) return

        var botRaw = this.user?.id || this.user?.jid || ''
        var botP = findParticipant(meta, botRaw)
        var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'

        // 1. CEK BOT ADMIN DULU — jika tidak, hapus saja tanpa kick
        if (!isBotAdmin) {
            try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}
            return
        }

        // 2. HAPUS PESAN
        var deleted = false
        try {
            await this.sendMessage(m.chat, { delete: m.key })
            deleted = true
        } catch (e) {
            console.error('[antifakeadmin] Gagal hapus:', e?.message || e)
        }

        // 3. KICK dengan JID yang benar (dari metadata)
        var kicked = false
        try {
            await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove')
            kicked = true
        } catch (e) {
            console.error('[antifakeadmin] Gagal kick:', e?.message || e)
        }

        // Verifikasi kick
        if (kicked) {
            await new Promise(r => setTimeout(r, 2500))
            try {
                var meta2 = await this.groupMetadata(m.chat)
                if (findParticipant(meta2, realSenderJid)) {
                    await this.groupParticipantsUpdate(m.chat, [realSenderJid], 'remove')
                }
            } catch (e) {}
        }

        // 4. NOTIFIKASI
        var now = Date.now()
        if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
            lastNotif.set(m.chat, now)
            var senderNum = realSenderJid.split('@')[0].split(':')[0]
            var groupName = meta.subject || 'grup ini'
            var waktu = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })

            var notif = '🚨 *FAKE ADMIN TERDETEKSI!* 🚨\n\n' +
                'Awas! Ada yang mencoba menyamar sebagai admin/owner di *' + groupName + '* dengan mengawali pesannya menggunakan gelar palsu. Tindakan ini ditindak tegas! 🛡️\n\n' +
                '👤 *Pelaku:* @' + senderNum + '\n' +
                '🗑️ *Pesan palsu:* ' + (deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌') + '\n' +
                '👢 *Sanksi:* ' + (kicked ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n' +
                '🕒 *Waktu:* ' + waktu + ' WIB\n\n' +
                FOOTER

            try {
                await this.sendMessage(m.chat, { text: notif, mentions: [realSenderJid] })
            } catch (e) {}
        }
    } catch (e) {
        console.error('[antifakeadmin] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
