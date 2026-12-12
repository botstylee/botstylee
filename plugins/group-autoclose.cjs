// create by botstylee
// Auto tutup grup jam 22:00, buka jam 05:00
// Bot harus admin di grup
// State per grup: db.data.chats[groupId].autoClose = true/false

var cron = require('node-cron')

var CLOSE_HOUR = 22
var OPEN_HOUR = 5

function tagAll(participants) {
    return participants
        .filter(p => p.id)
        .map(p => '@' + p.id.split('@')[0])
        .join(' ')
}

function mentionList(participants) {
    return participants
        .filter(p => p.id)
        .map(p => p.id)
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

var lastRun = {}

async function processGroup(conn, groupId, chat, action) {
    try {
        var meta = await conn.groupMetadata(groupId)
        var participants = meta.participants || []

        // LID-safe: cari JID bot dari metadata
        var botRaw = conn.user?.id || conn.user?.jid || ''
        var botParticipant = participants.find(p =>
            p.id === botRaw ||
            p.lid === botRaw ||
            (p.id && p.id.split('@')[0].split(':')[0] === botRaw.split('@')[0].split(':')[0])
        )
        var isBotAdmin = botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin')
        if (!isBotAdmin) {
            console.log(`[autoclose] Bot bukan admin di ${groupId}, skip`)
            return
        }

        if (action === 'close') {
            if (meta.announce) {
                console.log(`[autoclose] Grup ${groupId} sudah tertutup, skip`)
                return
            }
            await conn.groupSettingUpdate(groupId, 'announcement')
            var text = GOODNIGHT + '\n\n' + tagAll(participants)
            await conn.sendMessage(groupId, {
                text,
                mentions: mentionList(participants)
            })
            console.log(`[autoclose] ✅ Grup ${groupId} ditutup`)
        } else if (action === 'open') {
            if (!meta.announce) {
                console.log(`[autoclose] Grup ${groupId} sudah terbuka, skip`)
                return
            }
            await conn.groupSettingUpdate(groupId, 'not_announcement')
            var text2 = GOODMORNING + '\n\n' + tagAll(participants)
            await conn.sendMessage(groupId, {
                text: text2,
                mentions: mentionList(participants)
            })
            console.log(`[autoclose] ✅ Grup ${groupId} dibuka`)
        }
    } catch (e) {
        console.error(`[autoclose] Gagal proses ${action} di ${groupId}:`, e.message)
    }
}

async function checkAndRun(conn, db) {
    var now = new Date()
    var hour = now.getHours()
    var minute = now.getMinutes()

    if (minute !== 0) return

    var action = null
    if (hour === CLOSE_HOUR) action = 'close'
    else if (hour === OPEN_HOUR) action = 'open'
    if (!action) return

    var key = `${now.toDateString()}_${action}`
    if (lastRun[key]) return
    lastRun[key] = true

    var chats = db.data.chats || {}
    for (var groupId in chats) {
        if (!groupId.endsWith('@g.us')) continue
        var chat = chats[groupId]
        if (!chat.autoClose) continue

        await processGroup(conn, groupId, chat, action)
    }
}

// cron tiap menit
cron.schedule('* * * * *', async () => {
    if (!global.conn || !global.db || !global.db.data) return
    try {
        await checkAndRun(global.conn, global.db)
    } catch (e) {
        console.error('[autoclose] Error:', e.message)
    }
}, {
    scheduled: true,
    timezone: 'Asia/Jakarta'
})

var handler = m => m

handler.command = /^(autoclose|autocloseon|autocloseoff)$/i
handler.tags = ['group']
handler.help = ['autoclose on', 'autoclose off', 'autoclose status']
handler.admin = true
handler.group = true

handler.call = async function (m, { conn, args, command }) {
    var db = global.db
    if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
    var chat = db.data.chats[m.chat]

    // Cek bot admin dulu
    try {
        var meta = await conn.groupMetadata(m.chat)
        var botRaw = conn.user?.id || conn.user?.jid || ''
        var botP = (meta.participants || []).find(p =>
            p.id === botRaw ||
            p.lid === botRaw ||
            (p.id && p.id.split('@')[0].split(':')[0] === botRaw.split('@')[0].split(':')[0])
        )
        var isBotAdmin = botP && (botP.admin === 'admin' || botP.admin === 'superadmin')
        if (!isBotAdmin) {
            return conn.reply(m.chat, `⚠️ *Bot belum menjadi admin grup.*\n\nJadikan bot admin terlebih dahulu agar fitur auto tutup-buka bisa berfungsi.`, m)
        }
    } catch (e) {
        return conn.reply(m.chat, `❌ Gagal mengambil metadata grup: ${e.message}`, m)
    }

    if (command === 'autocloseon') {
        chat.autoClose = true
        return conn.reply(m.chat,
            `🌙 *AUTO TUTUP-BUKA GRUP AKTIF* ☀️\n\n` +
            `Grup ini akan otomatis:\n` +
            `• Ditutup pukul *22.00 WIB*\n` +
            `• Dibuka pukul *05.00 WIB*\n\n` +
            `Setiap malam, bot akan mengirim pesan selamat malam dan menutup grup. Setiap pagi, bot akan mengirim pesan selamat pagi dan membuka grup.\n\n` +
            `_Pastikan bot tetap admin agar fitur ini berjalan lancar._`,
            m)
    }

    if (command === 'autocloseoff') {
        chat.autoClose = false
        return conn.reply(m.chat, `☀️ Auto tutup-buka grup *dimatikan*.\n\nGrup tidak akan ditutup atau dibuka otomatis lagi.`, m)
    }

    var sub = (args[0] || '').toLowerCase()
    if (sub === 'on') {
        chat.autoClose = true
        return conn.reply(m.chat,
            `🌙 *AUTO TUTUP-BUKA GRUP AKTIF* ☀️\n\n` +
            `Grup ini akan otomatis ditutup pukul *22.00 WIB* dan dibuka pukul *05.00 WIB*.\n\n` +
            `_Pastikan bot tetap admin._`,
            m)
    }
    if (sub === 'off') {
        chat.autoClose = false
        return conn.reply(m.chat, `☀️ Auto tutup-buka grup *dimatikan*.`, m)
    }

    return conn.reply(m.chat,
        `📋 *AUTO TUTUP-BUKA GRUP*\n\n` +
        `Status: *${chat.autoClose ? '✅ AKTIF' : '❌ NONAKTIF'}*\n` +
        `Jadwal tutup: *22.00 WIB*\n` +
        `Jadwal buka: *05.00 WIB*\n\n` +
        `*Command:*\n` +
        `• \`.autoclose on\` — aktifkan\n` +
        `• \`.autoclose off\` — matikan\n` +
        `• \`.autoclose status\` — lihat status\n\n` +
        `_Bot harus admin agar fitur ini berfungsi._`,
        m
    )
}

module.exports = handler
