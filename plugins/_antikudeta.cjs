// ============================================================
//  _antikudeta.cjs — Anti Kudeta Admin Grup (LID-safe, Baileys v7)
//  Deteksi:
//   • PROMOTE (29) — promote member jadi admin
//   • DEMOTE (30) — demote admin jadi member
//   • REMOVE (32) — kick member
//   • ADD (27) — tambah member (opsional, bisa di-disable)
//  Perilaku:
//   • Pelaku non-admin/non-owner → kick pelaku
//   • Target di-restore (promote/demote dibalik, remove tidak bisa restore)
//   • Bot harus admin untuk kick/restore
//   • Owner, admin, bot sendiri → kebal
// ============================================================

var handler = m => m

// ✅ PERBAIKAN: deteksi semua aksi kudeta
// 29 = PROMOTE, 30 = DEMOTE, 32 = REMOVE (kick)
// 27 = ADD (opsional — bisa di-enable jika ingin deteksi add)
var KUDETA_STUBS = {
    29: 'promote',
    30: 'demote',
    32: 'remove'
}

var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var lastNotif = new Map()
var metaCache = new Map()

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

// ✅ PERBAIKAN: findParticipant dengan nomor (LID/PN safe)
function findParticipant(meta, jid) {
    if (!jid || !meta?.participants) return null
    var norm = normalizeJid(jid)
    var num = getNumber(jid)
    if (!num && !norm) return null
    return meta.participants.find(function(p) {
        if (!p) return false
        if (p.id === jid || p.lid === jid || p.jid === jid || p.phoneNumber === jid) return true
        if (norm && (normalizeJid(p.id) === norm || normalizeJid(p.lid || '') === norm || normalizeJid(p.jid || '') === norm || normalizeJid(p.phoneNumber || '') === norm)) return true
        var pnum = getNumber(p.id || p.lid || p.phoneNumber || p.jid || '')
        return !!(num && pnum && pnum === num)
    }) || null
}

// ✅ PERBAIKAN: isOwnerJid dengan nomor (LID/PN safe)
function isOwnerJid(jid) {
    var num = getNumber(jid)
    if (!num) return false
    var ownerNum = String(global.nomorown || '').replace(/\D/g, '')
    if (ownerNum && num === ownerNum) return true
    var owners = global.owner || []
    for (var i = 0; i < owners.length; i++) {
        var o = owners[i]
        var oNum = Array.isArray(o) ? (o[0] || '') : o
        oNum = String(oNum).replace(/\D/g, '')
        if (oNum && num === oNum) return true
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
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var db = global.db
        var chat = (db?.data?.chats || {})[m.chat] || {}
        if (!chat.antiKudeta) return
        if (chat.isBanned) return

        // ✅ PERBAIKAN: cek semua aksi kudeta
        var action = KUDETA_STUBS[m.messageStubType]
        if (!action) return

        var meta = await getMeta(this, m.chat)
        if (!meta?.participants) return

        // ✅ PERBAIKAN: cek enabler masih admin (pakai nomor)
        if (chat.antiKudeta_enabledBy) {
            var enabler = findParticipant(meta, chat.antiKudeta_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin && !isOwnerJid(chat.antiKudeta_enabledBy)) {
                chat.antiKudeta = false
                delete chat.antiKudeta_enabledBy
                return
            }
        }

        // ✅ PERBAIKAN: resolve pelaku
        var rawActor = m.key?.participant || m.key?.participantAlt || m.sender || ''
        var actorP = findParticipant(meta, rawActor)
        // ✅ Fallback: coba dengan m.sender jika rawActor tidak ditemukan
        if (!actorP && m.sender) actorP = findParticipant(meta, m.sender)
        var realActorJid = actorP?.id || actorP?.lid || actorP?.phoneNumber || normalizeJid(rawActor)
        if (!realActorJid) return

        // ✅ PERBAIKAN: cek pelaku admin/owner
        var actorIsAdmin = actorP?.admin === 'admin' || actorP?.admin === 'superadmin'
        if (actorIsAdmin || isOwnerJid(realActorJid) || isOwnerJid(rawActor)) {
            // Pelaku admin atau owner → abaikan
            return
        }

        // ✅ PERBAIKAN: cek bot admin
        var botIds = [this.user?.id, this.user?.jid, this.user?.lid].filter(Boolean)
        var botP = null
        for (var bid of botIds) {
            botP = findParticipant(meta, bid)
            if (botP) break
        }
        var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
        if (!isBotAdmin) {
            console.log(`[antikudeta] Bot bukan admin di ${m.chat}, skip`)
            return
        }

        // ✅ PERBAIKAN: ambil semua target dari stubParams
        var stubParams = m.messageStubParameters || []
        var targets = stubParams.map(t => {
            var tp = findParticipant(meta, t)
            return tp?.id || tp?.lid || tp?.phoneNumber || normalizeJid(t)
        }).filter(Boolean)

        // ✅ PERBAIKAN: kick pelaku (coba semua ID pelaku)
        var kicked = false
        var kickIds = [realActorJid, actorP?.lid, actorP?.phoneNumber].filter(Boolean)
        kickIds = [...new Set(kickIds)]
        for (var kickId of kickIds) {
            try {
                await this.groupParticipantsUpdate(m.chat, [kickId], 'remove')
                kicked = true
                break
            } catch (e) {
                console.error(`[antikudeta] Gagal kick ${kickId}:`, e?.message || e)
            }
        }

        // ✅ PERBAIKAN: restore target (semua target, bukan hanya [0])
        var restored = 0
        var restoreFailed = 0
        for (var targetJid of targets) {
            if (!targetJid) continue
            if (normalizeJid(targetJid) === normalizeJid(realActorJid)) continue
            try {
                if (action === 'promote') {
                    // Pelaku promote target → demote target (balik)
                    await this.groupParticipantsUpdate(m.chat, [targetJid], 'demote')
                    restored++
                } else if (action === 'demote') {
                    // Pelaku demote target → promote target (balik)
                    await this.groupParticipantsUpdate(m.chat, [targetJid], 'promote')
                    restored++
                } else if (action === 'remove') {
                    // Pelaku kick target → tidak bisa restore (harus join ulang)
                    // Tapi kita bisa coba add kembali jika target masih di kontak
                    try {
                        await this.groupParticipantsUpdate(m.chat, [targetJid], 'add')
                        restored++
                    } catch (e) {
                        // Gagal add — target harus join manual
                        restoreFailed++
                    }
                }
            } catch (e) {
                console.error(`[antikudeta] Gagal restore ${targetJid}:`, e?.message || e)
                restoreFailed++
            }
        }

        // ✅ PERBAIKAN: notifikasi
        var now = Date.now()
        if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
            lastNotif.set(m.chat, now)
            var actorNum = getNumber(realActorJid)
            var targetNums = targets.map(t => getNumber(t)).filter(Boolean)
            var actionLabel = action === 'promote' ? 'Promote' : action === 'demote' ? 'Demote' : 'Kick'
            var notif = '🚨 *KUDETA ADMIN TERDETEKSI!* 🚨\n\n' +
                'Perubahan struktur admin ilegal di *' + (meta.subject || 'grup ini') + '*.\n\n' +
                '👤 *Pelaku:* @' + actorNum + '\n' +
                '🎯 *Target:* ' + (targetNums.length ? targetNums.map(n => '@' + n).join(', ') : '-') + '\n' +
                '⚡ *Aksi:* ' + actionLabel + '\n' +
                '👢 *Pelaku:* ' + (kicked ? 'Dikeluarkan ✅' : 'Gagal ❌') + '\n' +
                '🔄 *Struktur:* ' + (restored > 0 ? `Dipulihkan ${restored} ✅` : 'Gagal ❌') + '\n' +
                (restoreFailed > 0 ? `⚠️ *Gagal restore:* ${restoreFailed}\n` : '') +
                '\n' + FOOTER
            var mentions = [realActorJid, ...targets].filter(Boolean)
            mentions = [...new Set(mentions)]
            try {
                await this.sendMessage(m.chat, { text: notif, mentions: mentions })
            } catch (e) {
                console.error('[antikudeta] Gagal kirim notif:', e?.message || e)
            }
        }
    } catch (e) {
        console.error('[antikudeta] Error:', e?.message || e)
    }
}

handler.group = true
module.exports = handler
