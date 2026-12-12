// ============================================================
//  _antilink.cjs — Anti Link Grup WhatsApp (LID-safe, Baileys v7)
//  Perbaikan kunci:
//   • Resolusi JID pengirim dari metadata grup (bukan m.sender mentah)
//   • Pengecekan bot admin SEBELUM hapus/kick
//   • Hapus pesan + kick dengan verifikasi
//   • Notifikasi anti-spam (cooldown per pengirim)
//   • Deteksi link grup WhatsApp saja (chat.whatsapp.com)
// ============================================================

var handler = m => m

var ALLOW_OWN_GROUP_LINK = false
var NOTIF_COOLDOWN = 10 * 1000
var linkRegex = /(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{10,})/gi

var lastNotif = new Map()
var ownCodeCache = new Map()
var OWN_CODE_TTL = 5 * 60 * 1000

async function getOwnGroupCode(conn, chat) {
    var cached = ownCodeCache.get(chat)
    if (cached && (Date.now() - cached.at) < OWN_CODE_TTL) return cached.code
    try {
        var code = await conn.groupInviteCode(chat)
        ownCodeCache.set(chat, { code, at: Date.now() })
        return code
    } catch (e) { return null }
}

function normalizeJid(jid) {
    if (!jid || typeof jid !== 'string') return ''
    var parts = jid.split('@')
    if (parts.length < 2) return jid
    return parts[0].split(':')[0] + '@' + parts[1]
}

// ✅ Cari participant di metadata berdasarkan id, lid, atau phoneNumber
function findParticipant(meta, jid) {
    if (!jid || !meta?.participants) return null
    var norm = normalizeJid(jid)
    var num = String(jid).split('@')[0].split(':')[0]
    return meta.participants.find(function(p) {
        if (!p) return false
        if (p.id === jid || p.lid === jid || p.phoneNumber === jid) return true
        if (norm && (normalizeJid(p.id) === norm || normalizeJid(p.lid || '') === norm || normalizeJid(p.phoneNumber || '') === norm)) return true
        var pnum = String(p.id || p.lid || p.phoneNumber || '').split('@')[0].split(':')[0]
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

handler.before = async function(m, { conn, isAdmin, isBotAdmin, isOwner, participants, groupMetadata }) {
    try {
        if (m.isBaileys && m.fromMe) return true
        if (!m.isGroup) return false

        var chat = db.data.chats[m.chat] || {}
        if (!chat.antiLink) return true

        // ── 0. Deteksi link grup di teks pesan ──
        var text = m.text || ''
        var found = text.match(linkRegex)
        linkRegex.lastIndex = 0
        if (!found || !found.length) return true

        // Opsi: izinkan link grup sendiri
        if (ALLOW_OWN_GROUP_LINK) {
            var ownCode = await getOwnGroupCode(conn, m.chat)
            if (ownCode && found.every(u => u.includes('/' + ownCode))) return true
        }

        // ── 1. Ambil metadata grup (wajib untuk resolve JID) ──
        var meta = groupMetadata
        if (!meta?.participants) {
            try { meta = await conn.groupMetadata(m.chat) } catch (e) { meta = null }
        }
        if (!meta?.participants) {
            console.log('[antilink] Gagal ambil metadata grup, skip')
            return true
        }

        // ── 2. Resolve pengirim dari metadata ──
        var rawSender = m.key?.participant || m.key?.participantAlt || m.sender || ''
        var senderP = findParticipant(meta, rawSender)

        // Fallback: coba participantAlt jika rawSender LID
        if (!senderP && m.key?.participantAlt) {
            senderP = findParticipant(meta, m.key.participantAlt)
        }

        // JID valid untuk kick = participant.id dari metadata
        var kickJid = senderP?.id || null
        var senderNum = (kickJid || rawSender || '').split('@')[0].split(':')[0]

        if (!kickJid) {
            console.log('[antilink] Tidak bisa resolve JID pengirim, hanya hapus pesan jika memungkinkan')
        }

        // ── 3. Cek enabler masih admin ──
        if (chat.antiLink_enabledBy) {
            var enabler = findParticipant(meta, chat.antiLink_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin && !isOwner) {
                chat.antiLink = false
                delete chat.antiLink_enabledBy
                return true
            }
        }

        // ── 4. Cek admin/owner (kebal) ──
        var senderIsAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin' || isAdmin
        var botId = conn.user?.id || conn.user?.jid || ''
        var botP = findParticipant(meta, botId)
        var botIsAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin' || isBotAdmin

        if (senderIsAdmin || isOwnerJid(kickJid || rawSender) || (kickJid && normalizeJid(kickJid) === normalizeJid(botId))) {
            console.log('[antilink] Pengirim admin/owner/bot — diabaikan')
            return true
        }

        // ── 5. Bot HARUS admin untuk hapus & kick ──
        if (!botIsAdmin) {
            console.log('[antilink] Bot bukan admin — tidak bisa hapus/kick')
            // Kirim notifikasi ke grup sekali (cooldown)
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

        // ── 6. HAPUS PESAN LINK ──
        var deleted = false
        try {
            await conn.sendMessage(m.chat, { delete: m.key })
            deleted = true
            console.log('[antilink] Pesan link dihapus dari', kickJid || rawSender)
        } catch (e) {
            console.error('[antilink] Gagal hapus:', e?.message || e)
        }

        // ── 7. KICK PENGIRIM (verifikasi) ──
        var kicked = false
        if (kickJid) {
            try {
                await conn.groupParticipantsUpdate(m.chat, [kickJid], 'remove')
                kicked = true
                console.log('[antilink] Pengirim di-kick:', kickJid)
            } catch (e) {
                console.error('[antilink] Gagal kick:', e?.message || e)
            }

            // Verifikasi: jika masih ada, coba sekali lagi
            if (kicked) {
                await new Promise(r => setTimeout(r, 2500))
                try {
                    var meta2 = await conn.groupMetadata(m.chat)
                    if (findParticipant(meta2, kickJid)) {
                        await conn.groupParticipantsUpdate(m.chat, [kickJid], 'remove')
                        console.log('[antilink] Kick percobaan ke-2 berhasil:', kickJid)
                    }
                } catch (e) {}
            }
        }

        // ── 8. NOTIFIKASI (cooldown per chat) ──
        var now = Date.now()
        if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
            lastNotif.set(m.chat, now)
            var groupName = meta.subject || 'grup ini'
            var notif = `🚫 *LINK GRUP TERDETEKSI* 🚫\n\n` +
                `👤 *Pengirim:* @${senderNum}\n` +
                `📛 *Alasan:* Mengirim link grup WhatsApp di *${groupName}*\n` +
                `🗑️ *Pesan:* ${deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌'}\n` +
                `👢 *Kick:* ${kicked ? 'Berhasil ✅' : 'Gagal ❌'}\n\n` +
                `_Fitur keamanan oleh Benniismael_`
            var mentions = []
            if (kickJid) mentions.push(kickJid)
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
