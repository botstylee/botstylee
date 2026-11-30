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

var GOODNIGHT = `🌙 *SELAMAT MALAM, SEMUANYA* 🌙

Waktu sudah menunjukkan pukul 22.00. Grup ini akan *ditutup* sampai besok pagi pukul 05.00.

Tidur yang cukup, ya. Istirahatkan mata, tenangkan pikiran, dan biarkan tubuh memulihkan energi. Besok masih banyak hal baik yang menunggu untuk dikerjakan.

Jangan lupa:
• Matikan notifikasi yang tidak perlu
• Simpan HP di tempat yang aman
• Minum air putih sebelum tidur
• Ucapkan doa sesuai kepercayaan masing-masing

Semoga tidurmu nyenyak, mimpi indah, dan bangun dengan hati yang lapang. Sampai jumpa besok pagi. Selamat beristirahat. 🌙✨`

var GOODMORNING = `☀️ *SELAMAT PAGI, SEMUANYA* ☀️

Waktu sudah menunjukkan pukul 05.00. Grup ini sudah *dibuka kembali*. Semua anggota sudah bisa mengirim pesan seperti biasa.

Bagaimana tidurmu? Semoga cukup dan berkualitas. Hari baru sudah dimulai, dan ini kesempatan baru untuk melakukan hal-hal baik.

Jangan lupa:
• Minum air putih setelah bangun
• Regangkan badan sebentar
• Siapkan sarapan
• Tulis satu hal yang ingin kamu capai hari ini

Semoga harimu menyenangkan, rezekinya lancar, dan semua urusan dipermudah. Selamat beraktivitas. ☀️🌻`

var lastRun = {}

async function processGroup(conn, groupId, chat, action) {
    try {
        var meta = await conn.groupMetadata(groupId)
        var participants = meta.participants || []

        if (action === 'close') {
            if (meta.announce) {
                await conn.reply(groupId, '🌙 Grup sudah dalam mode tertutup. Melewati proses tutup.', null)
                return
            }
            await conn.groupSettingUpdate(groupId, 'announcement')
            var text = GOODNIGHT + '\n\n' + tagAll(participants)
            await conn.sendMessage(groupId, {
                text,
                mentions: mentionList(participants)
            })
        } else if (action === 'open') {
            if (!meta.announce) {
                await conn.reply(groupId, '☀️ Grup sudah dalam mode terbuka. Melewati proses buka.', null)
                return
            }
            await conn.groupSettingUpdate(groupId, 'not_announcement')
            var text2 = GOODMORNING + '\n\n' + tagAll(participants)
            await conn.sendMessage(groupId, {
                text: text2,
                mentions: mentionList(participants)
            })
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

        var meta
        try {
            meta = await conn.groupMetadata(groupId)
        } catch {
            continue
        }

        var botJid = conn.user.id.split(':')[0] + '@s.whatsapp.net'
        var botParticipant = (meta.participants || []).find(p => p.id === botJid)
        var isBotAdmin = botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin')
        if (!isBotAdmin) continue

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

    if (command === 'autocloseon') {
        chat.autoClose = true
        return conn.reply(m.chat, `✅ Auto tutup-buka grup *diaktifkan*.\n\nGrup akan ditutup tiap pukul *22.00* dan dibuka tiap pukul *05.00*.\nBot harus admin agar berfungsi.`, m)
    }

    if (command === 'autocloseoff') {
        chat.autoClose = false
        return conn.reply(m.chat, `✅ Auto tutup-buka grup *dimatikan*.`, m)
    }

    var sub = (args[0] || '').toLowerCase()
    if (sub === 'on') {
        chat.autoClose = true
        return conn.reply(m.chat, `✅ Auto tutup-buka grup *diaktifkan*.`, m)
    }
    if (sub === 'off') {
        chat.autoClose = false
        return conn.reply(m.chat, `✅ Auto tutup-buka grup *dimatikan*.`, m)
    }

    return conn.reply(m.chat,
        `📋 *Auto Tutup-Buka Grup*\n\n` +
        `Status: *${chat.autoClose ? 'AKTIF' : 'NONAKTIF'}*\n` +
        `Jadwal tutup: *22.00*\n` +
        `Jadwal buka: *05.00*\n\n` +
        `Command:\n` +
        `• .autoclose on — aktifkan\n` +
        `• .autoclose off — matikan\n` +
        `• .autoclose status — lihat status`,
        m
    )
}

module.exports = handler
