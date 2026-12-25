// ============================================================
//  _antilink.cjs — Anti Link Grup WhatsApp (LID-safe, Baileys v7)
//  Perilaku:
//   • Link grup LAIN → hapus pesan + kick pengirim (dengan verifikasi)
//   • Link grup SENDIRI → diabaikan total (tidak hapus, tidak kick, tidak notif)
//   • Admin, owner, bot sendiri → kebal
//   • Bot bukan admin → tidak bisa hapus/kick, beri notifikasi sekali
// ============================================================

var handler = m => m

var NOTIF_COOLDOWN = 10 * 1000
var KICK_DELAY_MS = 800
var VERIFY_DELAY_MS = 2500
var linkRegex = /(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{10,})/gi

var lastNotif = new Map()
var ownCodeCache = new Map()
var OWN_CODE_TTL = 5 * 60 * 1000

// ── Helper ──
function getNumber(jid) {
    if (!jid) return ''
    return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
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
    var num = getNumber(jid)
    return meta.participants.find(function(p) {
        if (!p) return false
        if (p.id === jid || p.lid === jid || p.jid === jid || p.phoneNumber === jid) return true
        if (norm && (normalizeJid(p.id) === norm || normalizeJid(p.lid || '') === norm || normalizeJid(p.jid || '') === norm || normalizeJid(p.phoneNumber || '') === norm)) return true
        var pnum = getNumber(p.id || p.lid || p.phoneNumber || '')
        return !!(num && pnum && pnum === num)
    }) || null
}

function isOwnerJid(jid) {
    var num = getNumber(jid)
    if (!num) return false
    var ownerNum = String(global.nomorown || '').replace(/\D/g, '')
    if (ownerNum && num === ownerNum) return true
    var owners = global.owner || []
    for (var i = 0; i < owners.length; i++) {
        var o = owners[i]
        var oNum = String(Array.isArray(o) ? o[0] : o).replace(/\D/g, '')
        if (oNum && num === oNum) return true
    }
    return false
}

async function getOwnGroupCode(conn, chat) {
    var cached = ownCodeCache.get(chat)
    if (cached && (Date.now() - cached.at) < OWN_CODE_TTL) return cached.code
    try {
        var code = await conn.groupInviteCode(chat)
        ownCodeCache.set(chat, { code, at: Date.now() })
        return code
    } catch (e) { return null }
}

function delay(ms) {
    return new Promise(r => setTimeout(r, ms))
}

// ── Handler utama ──
handler.before = async function(m, extra) {
    try {
        var conn = extra?.conn || this
        var isAdmin = extra?.isAdmin
        var isBotAdmin = extra?.isBotAdmin
        var isOwner = extra?.isOwner
        var participants = extra?.participants
        var groupMetadata = extra?.groupMetadata

        if (!m) return true
        if (m.fromMe) return true
        if (!m.isGroup) return false

        // ── 0. Ambil chat config ──
        if (!db?.data?.chats) return true
        var chat = db.data.chats[m.chat]
        if (!chat) {
            // Coba fallback: cari berdasarkan remoteJid
            var rj = m.key?.remoteJid
            if (rj && rj !== m.chat) chat = db.data.chats[rj]
        }
        if (!chat) return true
        if (!chat.antiLink) return true
        if (chat.isBanned) return true

        // ── 1. Deteksi link grup di teks pesan ──
        var text = m.text || ''
        linkRegex.lastIndex = 0
        var found = text.match(linkRegex)
        linkRegex.lastIndex = 0
        if (!found || !found.length) return true

        // ── 2. Ambil metadata grup ──
        var meta = groupMetadata
        if (!meta?.participants) {
            try { meta = await conn.groupMetadata(m.chat) } catch (e) { meta = null }
        }
        if (!meta?.participants) {
            console.log('[antilink] Gagal ambil metadata grup, skip')
            return true
        }

        // ── 3. Resolve pengirim dari metadata ──
        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''
        var senderP = findParticipant(meta, rawSender)
        if (!senderP && m.key?.participantAlt) senderP = findParticipant(meta, m.key.participantAlt)
        if (!senderP && m.sender) senderP = findParticipant(meta, m.sender)

        var kickJid = senderP?.id || senderP?.lid || senderP?.phoneNumber || null
        var senderNum = getNumber(kickJid || rawSender)
        var senderDisplay = senderP?.id || rawSender

        // ── 4. Cek enabler masih admin ──
        if (chat.antiLink_enabledBy) {
            var enabler = findParticipant(meta, chat.antiLink_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin && !isOwner) {
                chat.antiLink = false
                delete chat.antiLink_enabledBy
                return true
            }
        }

        // ── 5. Kebal: admin, owner, bot sendiri ──
        var senderIsAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin' || isAdmin === true
        var botId = conn.user?.id || conn.user?.jid || ''
        var botP = findParticipant(meta, botId)
        var botIsAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin' || isBotAdmin === true

        var isBotSender = kickJid && botId && normalizeJid(kickJid) === normalizeJid(botId)
        if (senderIsAdmin || isOwnerJid(kickJid || rawSender) || isBotSender) {
            console.log('[antilink] Pengirim admin/owner/bot — diabaikan')
            return true
        }

        // ── 6. Cek apakah semua link adalah link grup SENDIRI ──
        var ownCode = await getOwnGroupCode(conn, m.chat)
        if (ownCode) {
            var allOwn = found.every(u => u.includes('/' + ownCode))
            if (allOwn) {
                console.log('[antilink] Link grup sendiri dari', senderNum, '— diabaikan total')
                return true
            }
        }

        // ── 7. Bot HARUS admin untuk hapus & kick ──
        if (!botIsAdmin) {
            console.log('[antilink] Bot bukan admin — tidak bisa hapus/kick')
            var nowNB = Date.now()
            if (!lastNotif.has(m.chat) || (nowNB - lastNotif.get(m.chat)) > NOTIF_COOLDOWN * 6) {
                lastNotif.set(m.chat, nowNB)
                try {
                    await conn.sendMessage(m.chat, {
                        text: '⚠️ *AntiLink mendeteksi link grup* tapi bot bukan admin, jadi tidak bisa menghapus/mengeluarkan pengirim.\n\nJadikan bot admin grup agar fitur ini berfungsi.'
                    })
                } catch (e) {}
            }
            return true
        }

        // ── 8. HAPUS PESAN LINK ──
        var deleted = false
        try {
            await conn.sendMessage(m.chat, { delete: m.key })
            deleted = true
            console.log('[antilink] Pesan link dihapus dari', kickJid || rawSender)
        } catch (e) {
            console.error('[antilink] Gagal hapus:', e?.message || e)
        }

        // ── 9. KICK PENGIRIM (dengan verifikasi) ──
        var kicked = false
        if (kickJid) {
            await delay(KICK_DELAY_MS)
            try {
                await conn.groupParticipantsUpdate(m.chat, [kickJid], 'remove')
                kicked = true
                console.log('[antilink] Pengirim di-kick:', kickJid)
            } catch (e) {
                console.error('[antilink] Gagal kick:', e?.message || e)
            }

            // Verifikasi: jika masih ada, coba sekali lagi
            if (kicked) {
                await delay(VERIFY_DELAY_MS)
                try {
                    var meta2 = await conn.groupMetadata(m.chat)
                    if (findParticipant(meta2, kickJid)) {
                        await conn.groupParticipantsUpdate(m.chat, [kickJid], 'remove')
                        console.log('[antilink] Kick percobaan ke-2 berhasil:', kickJid)
                    }
                } catch (e) {}
            }
        }

        // ── 10. NOTIFIKASI (cooldown per chat) ──
        var now = Date.now()
        if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
            lastNotif.set(m.chat, now)
            var groupName = meta.subject || 'grup ini'
            var notif = `🚫 *LINK GRUP TERDETEKSI* 🚫\n\n` +
                `👤 *Pengirim:* @${senderNum}\n` +
                `📛 *Alasan:* Mengirim link grup WhatsApp lain di *${groupName}*\n` +
                `🗑️ *Pesan:* ${deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌'}\n` +
                `👢 *Kick:* ${kicked ? 'Berhasil ✅' : 'Gagal ❌'}\n\n` +
                `_Fitur keamanan oleh Benniismael_`
            var mentions = []
            if (senderDisplay) mentions.push(senderDisplay)
            try {
                await conn.sendMessage(m.chat, { text: notif, mentions })
            } catch (e) {
                console.error('[antilink] Gagal kirim notif:', e?.message || e)
            }
        }

        return true
    } catch (e) {
        console.error('[antilink] Error tak terduga:', e)
        return true
    }
}

handler.group = true
module.exports = handler
