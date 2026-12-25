// create by botstylee
// Auto tutup grup jam 22:00, buka jam 05:00
// Diaktifkan via .enable autoclose (sama seperti antilink)

var cron = require('node-cron')

var CLOSE_HOUR = 22
var OPEN_HOUR = 5

// ── State ──
var lastRun = new Map() // key: "YYYY-MM-DD_action" → true
var cronTask = null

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

function findParticipantByJid(meta, jid) {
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
    var p = findParticipantByJid(meta, jid)
    return !!(p && (p.admin === 'admin' || p.admin === 'superadmin'))
}

function isBotAdminInMeta(meta, conn) {
    var botIds = [conn.user?.id, conn.user?.jid, conn.user?.lid].filter(Boolean)
    for (var id of botIds) {
        if (isAdminInMeta(meta, id)) return true
    }
    return false
}

function tagAll(participants) {
    return participants.filter(p => p.id).map(p => '@' + p.id.split('@')[0]).join(' ')
}

function mentionList(participants) {
    return participants.filter(p => p.id).map(p => p.id)
}

var GOODNIGHT = `🌙 *SELAMAT MALAM, KELUARGA TERCINTA* 🌙

Malam ini telah merangkul kita dengan tenang. Pukul 22.00 sudah tiba, dan grup ini akan kami *tutup* sementara hingga esok pagi pukul 05.00.

Sebelum mata terpejam, izinkan kami mengingatkan: tubuhmu bukan mesin. Ia butuh istirahat, butuh jeda, butuh waktu untuk memulihkan diri. Tidur yang cukup bukan kemewahan, melainkan kebutuhan yang sering kita lupakan.

Jangan lupa:
• Matikan notifikasi yang tidak perlu
• Letakkan HP di tempat yang aman
• Minum air putih sebelum tidur
• Ucapkan doa sesuai kepercayaan masing-masing
• Maafkan diri sendiri atas hari yang belum sempurna

Semoga tidurmu nyenyak, mimpi indah, dan bangun dengan hati yang lebih lapang. Sampai jumpa besok pagi. Selamat beristirahat, semuanya. 🌙✨`

var GOODMORNING = `☀️ *SELAMAT PAGI, KELUARGA TERCINTA* ☀️

Mentari pagi telah menyapa. Pukul 05.00 sudah tiba, dan grup ini sudah *dibuka kembali*. Semua anggota sudah bisa mengirim pesan seperti biasa.

Bagaimana tidurmu? Semoga cukup dan berkualitas. Hari baru sudah dimulai, dan ini kesempatan baru untuk melakukan hal-hal baik, memperbaiki yang kemarin, dan melangkah lebih ringan.

Jangan lupa:
• Minum air putih setelah bangun
• Regangkan badan sebentar
• Siapkan sarapan yang sehat
• Tulis satu hal kecil yang ingin kamu capai hari ini
• Tarik napas dalam, lalu tersenyum

Semoga harimu menyenangkan, rezekinya lancar, dan semua urusan dipermudah. Selamat beraktivitas, semuanya. ☀️🌻`

async function processGroup(conn, groupId, action) {
    try {
        var meta = await conn.groupMetadata(groupId)
        var participants = meta.participants || []

        if (!isBotAdminInMeta(meta, conn)) {
            console.log(`[autoclose] Bot bukan admin di ${groupId}, skip`)
            return
        }

        // ✅ Cek announce dengan toleran: boolean true atau string 'true'
        var isAnnounce = meta.announce === true || meta.announce === 'true'

        if (action === 'close') {
            if (isAnnounce) {
                console.log(`[autoclose] Grup ${groupId} sudah tertutup, skip`)
                return
            }
            await conn.groupSettingUpdate(groupId, 'announcement')
            var text = GOODNIGHT + '\n\n' + tagAll(participants)
            await conn.sendMessage(groupId, { text, mentions: mentionList(participants) })
            console.log(`[autoclose] ✅ Grup ${groupId} ditutup`)
        } else if (action === 'open') {
            if (!isAnnounce) {
                console.log(`[autoclose] Grup ${groupId} sudah terbuka, skip`)
                return
            }
            try {
                await conn.groupSettingUpdate(groupId, 'not_announcement')
            } catch (e) {
                // Jika sudah terbuka, Baileys kadang throw error
                var msg = String(e?.message || e).toLowerCase()
                if (msg.includes('already') || msg.includes('not announce')) {
                    console.log(`[autoclose] Grup ${groupId} sudah terbuka, skip`)
                    return
                }
                throw e
            }
            var text2 = GOODMORNING + '\n\n' + tagAll(participants)
            await conn.sendMessage(groupId, { text: text2, mentions: mentionList(participants) })
            console.log(`[autoclose] ✅ Grup ${groupId} dibuka`)
        }
    } catch (e) {
        console.error(`[autoclose] Gagal proses ${action} di ${groupId}:`, e?.message || e)
    }
}

async function checkAndRun(conn, db) {
    var now = new Date()
    var hour = now.getHours()
    var minute = now.getMinutes()

    // ✅ Hanya jalan saat menit 0
    if (minute !== 0) return

    var action = null
    if (hour === CLOSE_HOUR) action = 'close'
    else if (hour === OPEN_HOUR) action = 'open'
    if (!action) return

    // ✅ Key unik per hari + action
    var dateKey = now.toISOString().slice(0, 10) // YYYY-MM-DD
    var key = `${dateKey}_${action}`
    if (lastRun.has(key)) return
    lastRun.set(key, true)

    // ✅ Bersihkan lastRun lama (lebih dari 2 hari)
    if (lastRun.size > 100) {
        var cutoff = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
        for (var [k] of lastRun) {
            if (k < cutoff) lastRun.delete(k)
        }
    }

    var chats = db.data.chats || {}
    for (var groupId in chats) {
        if (!groupId.endsWith('@g.us')) continue
        var chat = chats[groupId]
        if (!chat.autoClose) continue
        await processGroup(conn, groupId, action)
    }
}

// ✅ Bersihkan cron lama jika ada (untuk reload)
if (cronTask) {
    try { cronTask.stop() } catch (e) {}
    cronTask = null
}

cronTask = cron.schedule('* * * * *', async () => {
    if (!global.conn || !global.db || !global.db.data) return
    try {
        await checkAndRun(global.conn, global.db)
    } catch (e) {
        console.error('[autoclose] Error:', e?.message || e)
    }
}, {
    scheduled: true,
    timezone: 'Asia/Jakarta'
})

var handler = m => m

handler.command = /^(autoclose)$/i
handler.tags = ['group']
handler.help = ['autoclose']
handler.group = true

handler.call = async function (m, { conn }) {
    var chat = db.data.chats[m.chat] || {}
    return conn.reply(m.chat,
        `📋 *AUTO TUTUP-BUKA GRUP*\n\n` +
        `Status: *${chat.autoClose ? '✅ AKTIF' : '❌ NONAKTIF'}*\n` +
        `Jadwal tutup: *22.00 WIB*\n` +
        `Jadwal buka: *05.00 WIB*\n\n` +
        `*Cara mengaktifkan:*\n` +
        `• \`.enable autoclose\` — aktifkan\n` +
        `• \`.disable autoclose\` — matikan\n\n` +
        `_Bot harus admin agar fitur ini berfungsi._`, m)
}

// ✅ Export cronTask agar bisa di-stop saat reload
handler._cronTask = cronTask

module.exports = handler
