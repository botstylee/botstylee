// ==============================================================================
//  kalo ambil ini fiture jangan di apus autornya ya 
//  https://github.com/botstylee/botstylee — Penjaga Grup Terpadu (versi ringkas)
//  Fitur: antilink, antihidetag, antivirus, antikudeta,
//         autoclose, dan log aktivitas ke grup log.
//  Diaktifkan via .enable guardian
//  Create By Benniismael
// ==============================================================================

var handler = m => m
var cron = require('node-cron')

// ── Konfigurasi ──
var CONFIG = {
    autoclose: { closeHour: 22, openHour: 5 },
    antivirus: { maxTextLength: 2000, maxMentions: 20, maxNestedDepth: 6 },
    logGroup: null
}

var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var lastNotif = new Map()
var metaCache = new Map()
var lastAutoCloseRun = {}
var ownCodeCache = new Map()
var OWN_CODE_TTL = 5 * 60 * 1000

setInterval(() => {
    var now = Date.now()
    for (var [k, v] of lastNotif) if (now - v > 60000) lastNotif.delete(k)
    for (var [k, v] of ownCodeCache) if (now - v.at > OWN_CODE_TTL) ownCodeCache.delete(k)
}, 60000).unref()

// ── Helper LID-safe ──
function getNumber(jid) {
    if (!jid) return ''
    return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
}

function findParticipant(meta, jid) {
    if (!jid || !meta?.participants) return null
    var num = getNumber(jid)
    if (!num) return null
    return meta.participants.find(function(p) {
        if (!p) return false
        if (getNumber(p.id) === num) return true
        if (p.lid && getNumber(p.lid) === num) return true
        if (p.phoneNumber && getNumber(p.phoneNumber) === num) return true
        if (p.jid && getNumber(p.jid) === num) return true
        return false
    }) || null
}

function isAdminInMeta(meta, jid) {
    var p = findParticipant(meta, jid)
    return !!(p && (p.admin === 'admin' || p.admin === 'superadmin'))
}

function isBotAdminInMeta(meta, conn) {
    var botIds = [conn.user?.id, conn.user?.jid, conn.user?.lid].filter(Boolean)
    for (var id of botIds) if (isAdminInMeta(meta, id)) return true
    return false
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

async function getMeta(conn, chat) {
    var cached = metaCache.get(chat)
    if (cached && (Date.now() - cached.at) < META_CACHE_MS) return cached.meta
    try {
        var meta = await conn.groupMetadata(chat)
        metaCache.set(chat, { meta, at: Date.now() })
        return meta
    } catch (e) { return null }
}

// ✅ Ambil kode undangan grup sendiri (di-cache)
async function getOwnGroupCode(conn, chat) {
    var cached = ownCodeCache.get(chat)
    if (cached && (Date.now() - cached.at) < OWN_CODE_TTL) return cached.code
    try {
        var code = await conn.groupInviteCode(chat)
        if (code) ownCodeCache.set(chat, { code, at: Date.now() })
        return code || null
    } catch (e) { return null }
}

// ✅ Cek apakah semua link grup di teks adalah link grup SENDIRI
async function isOwnGroupLinkOnly(conn, chat, text) {
    var linkRegex = /(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{10,})/gi
    var found = (text || '').match(linkRegex)
    if (!found || !found.length) return false
    var code = await getOwnGroupCode(conn, chat)
    if (!code) return false
    return found.every(u => u.includes('/' + code))
}

// ── Deteksi ──
function isLinkGrup(text) {
    return /(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{10,})/i.test(text || '')
}

function isCrashPayload(msg) {
    if (!msg) return false
    var depth = 0, cur = msg
    while (cur && typeof cur === 'object' && depth < 60) {
        var keys = Object.keys(cur)
        if (keys.length === 1 && keys[0].endsWith('Message')) { cur = cur[keys[0]]; depth++ } else break
    }
    if (depth >= CONFIG.antivirus.maxNestedDepth) return true
    if (msg.protocolMessage?.placeholderResendMessage) return true
    var text = ''
    for (var k of Object.keys(msg)) {
        var part = msg[k]
        if (part && typeof part === 'object') {
            if (typeof part.caption === 'string') text = part.caption
            else if (typeof part.text === 'string') text = part.text
            else if (typeof part.content === 'string') text = part.content
        }
        if (text) break
    }
    if (text) {
        var rtl = (text.match(/[\u202A-\u202E\u200B-\u200F\u2066-\u2069]/g) || []).length
        if (rtl > 50) return true
        if (text.length > CONFIG.antivirus.maxTextLength) return true
    }
    for (var k2 of Object.keys(msg)) {
        var p2 = msg[k2]
        if (p2 && typeof p2 === 'object' && p2.contextInfo?.mentionedJid) {
            if (p2.contextInfo.mentionedJid.length > CONFIG.antivirus.maxMentions) return true
        }
    }
    return false
}

function isHidetag(m, meta) {
    var mentions = m.mentionedJid || []
    var text = m.text || ''
    if (mentions.length >= 10 && !text.includes('@')) return true
    var total = meta?.participants?.length || 0
    if (total > 0 && mentions.length >= 5 && mentions.length >= Math.floor(total * 0.3) && !text.includes('@')) return true
    return false
}

// ── Fungsi aksi ──
async function deleteMsg(conn, m) {
    try { await conn.sendMessage(m.chat, { delete: m.key }) } catch (e) {}
}

async function kickMember(conn, chat, targetJid) {
    try {
        await conn.groupParticipantsUpdate(chat, [targetJid], 'remove')
        return true
    } catch (e) { return false }
}

async function notifyGroup(conn, chat, text, mentions = []) {
    try { await conn.sendMessage(chat, { text, mentions }) } catch (e) {}
}

async function logActivity(conn, text) {
    var botJid = conn.user?.id || conn.user?.jid
    var logGroup = db.data.settings?.[botJid]?.logGroup
    if (!logGroup) return
    try {
        await conn.sendMessage(logGroup, { text: `📋 *LOG AKTIVITAS*\n\n${text}` })
    } catch (e) {}
}

async function handleViolation(conn, m, meta, kind, detail) {
    var chat = m.chat
    var senderNum = getNumber(m.sender) || getNumber(m.key?.participant) || ''

    // 1. Hapus pesan
    await deleteMsg(conn, m)

    // 2. Kick (jika bot admin)
    var kicked = false
    if (meta && isBotAdminInMeta(meta, conn)) {
        var targetJid = findParticipant(meta, m.sender)?.id || findParticipant(meta, m.key?.participant)?.id || m.sender
        kicked = await kickMember(conn, chat, targetJid)
        if (kicked) {
            await new Promise(r => setTimeout(r, 2500))
            var meta2 = await getMeta(conn, chat)
            if (meta2 && findParticipant(meta2, targetJid)) {
                await kickMember(conn, chat, targetJid)
            }
        }
    }

    // 3. Notif ke grup (cooldown)
    var now = Date.now()
    if (!lastNotif.has(chat) || (now - lastNotif.get(chat)) > NOTIF_COOLDOWN) {
        lastNotif.set(chat, now)
        var groupName = meta?.subject || 'grup ini'
        var notif = `🚨 *${kind} TERDETEKSI!* 🚨\n\n` +
            `👤 *Pelaku:* @${senderNum}\n` +
            `📛 *Detail:* ${detail}\n` +
            `🗑️ *Pesan:* Dihapus ✅\n` +
            `👢 *Sanksi:* ${kicked ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌'}\n\n` +
            FOOTER
        await notifyGroup(conn, chat, notif, [m.sender])
    }

    // 4. Log ke grup log
    await logActivity(conn, `Grup: *${meta?.subject || chat}*\nPelaku: @${senderNum}\nJenis: *${kind}*\nDetail: ${detail}\nSanksi: ${kicked ? 'Kick ✅' : 'Gagal ❌'}`)
}

// ── Handler utama ──
handler.all = async function(m) {
    try {
        if (m.isBaileys || !m.message || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var db = global.db
        var chat = (db?.data?.chats || {})[m.chat] || {}
        if (!chat.guardian) return

        // ✅ Skip command agar tidak bentrok dengan handler command
        if (m.isCommand) return

        var meta = await getMeta(this, m.chat)
        if (!meta?.participants) return

        // Guard: enabler harus admin
        if (chat.guardian_enabledBy) {
            if (!isAdminInMeta(meta, chat.guardian_enabledBy) && !isOwnerJid(m.sender)) {
                chat.guardian = false
                delete chat.guardian_enabledBy
                return
            }
        }

        var sender = m.sender
        var senderP = findParticipant(meta, sender)
        var isAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
        if (isAdmin || isOwnerJid(sender)) return

        // ── 1. ANTI-LINK ──
        // ✅ PERBAIKAN: jika semua link adalah link grup SENDIRI → diabaikan total
        if (isLinkGrup(m.text)) {
            var ownOnly = await isOwnGroupLinkOnly(this, m.chat, m.text)
            if (ownOnly) {
                // Link grup sendiri → diam total (tidak hapus, tidak kick, tidak notif)
                return
            }
            await handleViolation(this, m, meta, 'LINK GRUP', 'Mengirim link grup WhatsApp lain')
            return
        }

        // ── 2. ANTI-HIDETAG ──
        if (isHidetag(m, meta)) {
            await handleViolation(this, m, meta, 'HIDETAG', 'Tag semua member tanpa @')
            return
        }

        // ── 3. ANTI-VIRUS ──
        if (isCrashPayload(m.message)) {
            await handleViolation(this, m, meta, 'CRASH PAYLOAD', 'Payload berbahaya (nesting/RTL/mention)')
            return
        }

        // ── 4. ANTI-KUDETA ──
        if (m.messageStubType === 29 || m.messageStubType === 30) {
            var action = m.messageStubType === 29 ? 'promote' : 'demote'
            var targetJid = (m.messageStubParameters || [])[0] || ''
            var actorIsAdmin = isAdminInMeta(meta, m.sender)

            if (!actorIsAdmin && !isOwnerJid(m.sender)) {
                var kicked = false
                if (isBotAdminInMeta(meta, this)) {
                    var targetActor = findParticipant(meta, m.sender)?.id || m.sender
                    kicked = await kickMember(this, m.chat, targetActor)
                    if (targetJid) {
                        try {
                            if (action === 'promote') await this.groupParticipantsUpdate(m.chat, [targetJid], 'demote')
                            else await this.groupParticipantsUpdate(m.chat, [targetJid], 'promote')
                        } catch (e) {}
                    }
                }
                var now = Date.now()
                if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
                    lastNotif.set(m.chat, now)
                    var notifK = `🚨 *KUDETA ADMIN TERDETEKSI!* 🚨\n\n` +
                        `👤 *Pelaku:* @${getNumber(m.sender)}\n` +
                        `🎯 *Target:* @${getNumber(targetJid)}\n` +
                        `⚡ *Aksi:* ${action}\n` +
                        `👢 *Pelaku:* ${kicked ? 'Dikeluarkan ✅' : 'Gagal ❌'}\n\n` +
                        FOOTER
                    await notifyGroup(this, m.chat, notifK, [m.sender, targetJid].filter(Boolean))
                }
                await logActivity(this, `Kudeta admin di *${meta.subject || m.chat}*\nPelaku: @${getNumber(m.sender)}\nTarget: @${getNumber(targetJid)}\nAksi: ${action}\nSanksi: ${kicked ? 'Kick ✅' : 'Gagal ❌'}`)
            }
            return
        }

    } catch (e) {
        console.error('[guardian] Error:', e?.message || e)
    }
}

// ── AUTO-CLOSE via cron ──
async function checkAutoClose(conn, db) {
    var now = new Date()
    var hour = now.getHours()
    var minute = now.getMinutes()
    if (minute !== 0) return

    var action = null
    if (hour === CONFIG.autoclose.closeHour) action = 'close'
    else if (hour === CONFIG.autoclose.openHour) action = 'open'
    if (!action) return

    var key = `${now.toDateString()}_${action}`
    if (lastAutoCloseRun[key]) return
    lastAutoCloseRun[key] = true

    var chats = db.data.chats || {}
    for (var groupId in chats) {
        if (!groupId.endsWith('@g.us')) continue
        var chat = chats[groupId]
        if (!chat.guardian || !chat.autoClose) continue

        var meta = await getMeta(conn, groupId)
        if (!meta?.participants) continue
        if (!isBotAdminInMeta(meta, conn)) continue

        try {
            if (action === 'close') {
                if (meta.announce === true) continue
                await conn.groupSettingUpdate(groupId, 'announcement')
                var text = `🌙 *SELAMAT MALAM, KELUARGA TERCINTA* 🌙\n\nPukul 22.00 sudah tiba. Grup ini ditutup sementara hingga esok pukul 05.00.\n\nTidur yang cukup, ya. Istirahatkan mata, tenangkan pikiran. Semoga tidurmu nyenyak dan bangun dengan hati yang lapang.\n\n${FOOTER}`
                await conn.sendMessage(groupId, { text })
            } else {
                try {
                    await conn.groupSettingUpdate(groupId, 'not_announcement')
                } catch (e) {
                    var msg = String(e?.message || e).toLowerCase()
                    if (msg.includes('already') || msg.includes('not announce')) continue
                    throw e
                }
                var text2 = `☀️ *SELAMAT PAGI, KELUARGA TERCINTA* ☀️\n\nPukul 05.00 sudah tiba. Grup ini sudah dibuka kembali.\n\nBagaimana tidurmu? Semoga cukup dan berkualitas. Selamat beraktivitas, semuanya.\n\n${FOOTER}`
                await conn.sendMessage(groupId, { text: text2 })
            }
        } catch (e) {
            console.error(`[guardian] AutoClose gagal di ${groupId}:`, e.message)
        }
    }
}

cron.schedule('* * * * *', async () => {
    if (!global.conn || !global.db || !global.db.data) return
    try {
        await checkAutoClose(global.conn, global.db)
    } catch (e) {
        console.error('[guardian] Cron error:', e.message)
    }
}, { scheduled: true, timezone: 'Asia/Jakarta' })

// ── Command handler ──
var cmdHandler = async (m, { conn, args, command, isOwner }) => {
    if (!m.isGroup) return global.dfail('group', m, conn)

    var meta = await getMeta(conn, m.chat)
    if (!meta) return m.reply('❌ Gagal mengambil metadata grup.')

    if (!isAdminInMeta(meta, m.sender) && !isOwner) {
        return global.dfail('admin', m, conn)
    }

    if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
    var chat = db.data.chats[m.chat]
    var sub = (args[0] || '').toLowerCase()

    if (sub === 'on' || command === 'guardianon') {
        chat.guardian = true
        chat.guardian_enabledBy = m.sender
        return m.reply(`🛡️ *GROUP GUARDIAN AKTIF* 🛡️\n\nGrup ini sekarang dilindungi.\n\n*Fitur aktif:*\n• Anti-link grup (link grup sendiri diizinkan)\n• Anti-hidetag\n• Anti-virus/crash\n• Anti-kudeta admin\n• Auto-close (jika \`.enable autoclose\`)\n\n_Log aktivitas dikirim ke grup log (atur via \`.setlog\`)._`)
    }

    if (sub === 'off' || command === 'guardianoff') {
        chat.guardian = false
        delete chat.guardian_enabledBy
        return m.reply(`🛡️ Group Guardian *dimatikan*.`)
    }

    return m.reply(`🛡️ *GROUP GUARDIAN* 🛡️\n\nStatus: *${chat.guardian ? '✅ AKTIF' : '❌ NONAKTIF'}*\nAuto-close: *${chat.autoClose ? '✅' : '❌'}*\n\n` +
        `*Command:*\n` +
        `• \`.guardian on\` — aktifkan\n` +
        `• \`.guardian off\` — matikan\n` +
        `• \`.guardian status\` — lihat status\n` +
        `• \`.enable autoclose\` — aktifkan auto-close\n` +
        `• \`.setlog <jid>\` — atur grup log`)
}

handler.command = /^(guardian|guardianon|guardianoff|setlog)$/i
handler.tags = ['group']
handler.help = ['guardian on', 'guardian off', 'guardian status', 'setlog <jid>']
handler.group = true
handler.call = cmdHandler

module.exports = handler
