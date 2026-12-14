// ============================================================
//  kalo ambil ini fiture jangan di apus autornya ya
//  https://github.com/botstylee/botstylee — Analitik & Intelijen Grup
//  Mengumpulkan data aktivitas grup di latar belakang dan
//  menyajikan laporan cerdas kepada admin.
//  Command: .stats, .top, .active, .passive, .trend, .leaderboard
//  Create By Benniismael
// ============================================================

var handler = m => m
var cron = require('node-cron')

var FOOTER = '_Group Intelligence — by Benniismael_'

// ── Helper ──
function getNumber(jid) {
    if (!jid) return ''
    return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
}

function getDateKey(date = new Date()) {
    return date.toISOString().split('T')[0] // YYYY-MM-DD
}

function getWeekKey(date = new Date()) {
    var d = new Date(date)
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - d.getDay())
    return d.toISOString().split('T')[0]
}

function getMonthKey(date = new Date()) {
    return date.toISOString().slice(0, 7) // YYYY-MM
}

function formatDuration(ms) {
    var s = Math.floor(ms / 1000)
    var m = Math.floor(s / 60)
    var h = Math.floor(m / 60)
    var d = Math.floor(h / 24)
    if (d > 0) return `${d} hari ${h % 24} jam`
    if (h > 0) return `${h} jam ${m % 60} menit`
    if (m > 0) return `${m} menit`
    return `${s} detik`
}

function formatNumber(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'jt'
    if (n >= 1000) return (n / 1000).toFixed(1) + 'rb'
    return String(n)
}

// ── Inisialisasi struktur data grup ──
function ensureGroupStats(chatId) {
    if (!db.data.groupStats) db.data.groupStats = {}
    if (!db.data.groupStats[chatId]) {
        db.data.groupStats[chatId] = {
            createdAt: Date.now(),
            members: {},      // jid -> { messages, media, commands, firstSeen, lastSeen, joinedAt }
            hourly: new Array(24).fill(0), // distribusi jam
            daily: {},        // tanggal -> count pesan
            weekly: {},       // minggu -> count pesan
            monthly: {},      // bulan -> count pesan
            commands: {},     // nama command -> count
            topMedia: {}      // jid -> count media
        }
    }
    return db.data.groupStats[chatId]
}

// ── Mencatat aktivitas ──
function recordActivity(m, isCommand, isMedia) {
    try {
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return
        var stats = ensureGroupStats(m.chat)
        var sender = m.sender
        var now = Date.now()

        // Member
        if (!stats.members[sender]) {
            stats.members[sender] = {
                messages: 0, media: 0, commands: 0,
                firstSeen: now, lastSeen: now, joinedAt: now
            }
        }
        var member = stats.members[sender]
        member.messages++
        member.lastSeen = now
        if (isCommand) member.commands++
        if (isMedia) member.media++

        // Jam
        var hour = new Date().getHours()
        stats.hourly[hour] = (stats.hourly[hour] || 0) + 1

        // Harian, mingguan, bulanan
        var dayKey = getDateKey()
        var weekKey = getWeekKey()
        var monthKey = getMonthKey()
        stats.daily[dayKey] = (stats.daily[dayKey] || 0) + 1
        stats.weekly[weekKey] = (stats.weekly[weekKey] || 0) + 1
        stats.monthly[monthKey] = (stats.monthly[monthKey] || 0) + 1

        // Command
        if (isCommand && m.plugin) {
            stats.commands[m.plugin] = (stats.commands[m.plugin] || 0) + 1
        }

        // Media
        if (isMedia) {
            stats.topMedia[sender] = (stats.topMedia[sender] || 0) + 1
        }

        // Cleanup daily > 30 hari
        var cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
        var cutoffKey = getDateKey(new Date(cutoff))
        for (var k in stats.daily) {
            if (k < cutoffKey) delete stats.daily[k]
        }
    } catch (e) {
        console.error('[intelligence] recordActivity error:', e.message)
    }
}

// ── Handler pencatat ──
handler.all = async function(m) {
    try {
        if (m.isBaileys || !m.message || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var isCommand = !!m.isCommand
        var msg = m.message || {}
        var isMedia = !!(msg.imageMessage || msg.videoMessage || msg.stickerMessage || msg.audioMessage || msg.documentMessage)

        recordActivity(m, isCommand, isMedia)
    } catch (e) {
        console.error('[intelligence] all error:', e.message)
    }
}

// ── Laporan otomatis ke grup log (opsional) ──
async function sendDailyReport(conn) {
    var botJid = conn.user?.id || conn.user?.jid
    var logGroup = db.data.settings?.[botJid]?.logGroup
    if (!logGroup) return

    try {
        var stats = db.data.groupStats || {}
        var report = '📊 *LAPORAN HARIAN GROUP INTELLIGENCE*\n\n'
        var today = getDateKey()
        var totalToday = 0
        var activeGroups = 0

        for (var chatId in stats) {
            if (!chatId.endsWith('@g.us')) continue
            var s = stats[chatId]
            var daily = s.daily?.[today] || 0
            if (daily > 0) activeGroups++
            totalToday += daily
        }

        report += `📅 Tanggal: ${new Date().toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}\n`
        report += `📈 Total pesan hari ini: *${formatNumber(totalToday)}*\n`
        report += `👥 Grup aktif: *${activeGroups}*\n`
        report += `📁 Total grup terpantau: *${Object.keys(stats).length}*\n\n`
        report += FOOTER

        await conn.sendMessage(logGroup, { text: report })
    } catch (e) {
        console.error('[intelligence] daily report error:', e.message)
    }
}

cron.schedule('0 23 * * *', async () => {
    if (!global.conn || !global.db || !global.db.data) return
    try {
        await sendDailyReport(global.conn)
    } catch (e) {
        console.error('[intelligence] cron error:', e.message)
    }
}, { scheduled: true, timezone: 'Asia/Jakarta' })

// ── Command handler ──
var cmdHandler = async (m, { conn, args, command, isOwner }) => {
    if (!m.isGroup) return global.dfail('group', m, conn)

    var meta = await conn.groupMetadata(m.chat).catch(() => null)
    var botJid = conn.user?.id || conn.user?.jid
    var senderNum = getNumber(m.sender)

    // Cek admin
    var isAdmin = false
    if (meta?.participants) {
        var p = meta.participants.find(function(x) {
            if (!x) return false
            return getNumber(x.id) === senderNum ||
                   (x.lid && getNumber(x.lid) === senderNum) ||
                   (x.phoneNumber && getNumber(x.phoneNumber) === senderNum)
        })
        isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
    }
    if (!isAdmin && !isOwner) return global.dfail('admin', m, conn)

    var stats = db.data.groupStats?.[m.chat]
    if (!stats) return m.reply('📊 Belum ada data aktivitas untuk grup ini. Mulai chat dan data akan terkumpul otomatis.')

    // ── .stats ──
    if (command === 'stats') {
        var totalMembers = Object.keys(stats.members).length
        var totalMessages = 0
        var totalMedia = 0
        var totalCommands = 0
        for (var jid in stats.members) {
            totalMessages += stats.members[jid].messages
            totalMedia += stats.members[jid].media
            totalCommands += stats.members[jid].commands
        }
        var today = getDateKey()
        var todayMessages = stats.daily?.[today] || 0
        var weekKey = getWeekKey()
        var weekMessages = stats.weekly?.[weekKey] || 0

        // Jam paling aktif
        var maxHour = 0, maxHourCount = 0
        for (var h = 0; h < 24; h++) {
            if ((stats.hourly[h] || 0) > maxHourCount) {
                maxHourCount = stats.hourly[h]
                maxHour = h
            }
        }

        // Top kontributor
        var top3 = Object.entries(stats.members)
            .sort((a, b) => b[1].messages - a[1].messages)
            .slice(0, 3)
            .map(([jid, data]) => `@${getNumber(jid)} — ${formatNumber(data.messages)} pesan`)
            .join('\n')

        return m.reply(
            `📊 *STATISTIK GRUP*\n` +
            `━━━━━━━━━━━━━━━━━━\n\n` +
            `👥 *Anggota tercatat:* ${totalMembers}\n` +
            `💬 *Total pesan:* ${formatNumber(totalMessages)}\n` +
            `🖼️ *Total media:* ${formatNumber(totalMedia)}\n` +
            `⚙️ *Total command:* ${formatNumber(totalCommands)}\n\n` +
            `📅 *Hari ini:* ${formatNumber(todayMessages)} pesan\n` +
            `📆 *Minggu ini:* ${formatNumber(weekMessages)} pesan\n` +
            `🕐 *Jam paling aktif:* ${maxHour}:00 - ${maxHour}:59\n\n` +
            `🏆 *Top 3 Kontributor:*\n${top3}\n\n` +
            FOOTER
        )
    }

    // ── .top ──
    if (command === 'top') {
        var entries = Object.entries(stats.members)
            .sort((a, b) => b[1].messages - a[1].messages)
            .slice(0, 10)
        if (!entries.length) return m.reply('Belum ada data anggota.')
        var text = `🏆 *TOP 10 KONTRIBUTOR GRUP* 🏆\n━━━━━━━━━━━━━━━━━━\n\n`
        entries.forEach(([jid, data], i) => {
            var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`
            text += `${medal} @${getNumber(jid)} — ${formatNumber(data.messages)} pesan\n`
            text += `   🖼️ ${data.media} media · ⚙️ ${data.commands} cmd\n`
        })
        text += `\n${FOOTER}`
        return m.reply(text, null, { mentions: entries.map(([jid]) => jid) })
    }

    // ── .active ──
    if (command === 'active') {
        var now = Date.now()
        var active = Object.entries(stats.members)
            .filter(([, data]) => now - data.lastSeen < 24 * 60 * 60 * 1000)
            .sort((a, b) => b[1].messages - a[1].messages)
        if (!active.length) return m.reply('Tidak ada anggota aktif dalam 24 jam terakhir.')
        var textA = `🔥 *ANGGOTA AKTIF (24 JAM)* 🔥\n━━━━━━━━━━━━━━━━━━\n\n`
        active.slice(0, 15).forEach(([jid, data], i) => {
            var lastSeen = formatDuration(now - data.lastSeen)
            textA += `${i + 1}. @${getNumber(jid)} — ${formatNumber(data.messages)} pesan\n   ⏱️ Terakhir: ${lastSeen} lalu\n`
        })
        textA += `\n${FOOTER}`
        return m.reply(textA, null, { mentions: active.slice(0, 15).map(([jid]) => jid) })
    }

    // ── .passive ──
    if (command === 'passive') {
        var nowP = Date.now()
        var passive = Object.entries(stats.members)
            .filter(([, data]) => nowP - data.lastSeen > 7 * 24 * 60 * 60 * 1000)
            .sort((a, b) => a[1].messages - b[1].messages)
        if (!passive.length) return m.reply('Semua anggota aktif dalam 7 hari terakhir.')
        var textP = `😴 *ANGGOTA PASIF (>7 HARI)* 😴\n━━━━━━━━━━━━━━━━━━\n\n`
        passive.slice(0, 15).forEach(([jid, data], i) => {
            var lastSeen = formatDuration(nowP - data.lastSeen)
            textP += `${i + 1}. @${getNumber(jid)} — ${formatNumber(data.messages)} pesan total\n   ⏱️ Terakhir: ${lastSeen} lalu\n`
        })
        textP += `\n${FOOTER}`
        return m.reply(textP, null, { mentions: passive.slice(0, 15).map(([jid]) => jid) })
    }

    // ── .trend ──
    if (command === 'trend') {
        var thisWeek = getWeekKey()
        var lastWeekDate = new Date()
        lastWeekDate.setDate(lastWeekDate.getDate() - 7)
        var lastWeek = getWeekKey(lastWeekDate)
        var curCount = stats.weekly?.[thisWeek] || 0
        var prevCount = stats.weekly?.[lastWeek] || 0
        var diff = curCount - prevCount
        var percent = prevCount > 0 ? ((diff / prevCount) * 100).toFixed(1) : 0

        return m.reply(
            `📈 *TREN AKTIVITAS MINGGUAN* 📈\n` +
            `━━━━━━━━━━━━━━━━━━\n\n` +
            `📅 *Minggu ini:* ${formatNumber(curCount)} pesan\n` +
            `📅 *Minggu lalu:* ${formatNumber(prevCount)} pesan\n\n` +
            `${diff >= 0 ? '📈 *Naik:* +' : '📉 *Turun:* '}${formatNumber(Math.abs(diff))} pesan\n` +
            `📊 *Perubahan:* ${percent}%\n\n` +
            FOOTER
        )
    }

    // ── .leaderboard ──
    if (command === 'leaderboard') {
        var totalM = Object.values(stats.members).reduce((a, b) => a + b.messages, 0)
        var avg = Object.keys(stats.members).length > 0 ? Math.round(totalM / Object.keys(stats.members).length) : 0

        var textL = `🏆 *LEADERBOARD GRUP* 🏆\n━━━━━━━━━━━━━━━━━━\n\n`
        textL += `📊 *Total pesan:* ${formatNumber(totalM)}\n`
        textL += `👥 *Anggota terpantau:* ${Object.keys(stats.members).length}\n`
        textL += `📈 *Rata-rata:* ${formatNumber(avg)} pesan/anggota\n\n`

        // Distribusi media vs teks
        var totalMediaL = Object.values(stats.members).reduce((a, b) => a + b.media, 0)
        var totalCmdL = Object.values(stats.members).reduce((a, b) => a + b.commands, 0)
        textL += `🖼️ *Media:* ${formatNumber(totalMediaL)} (${((totalMediaL / totalM) * 100 || 0).toFixed(1)}%)\n`
        textL += `⚙️ *Command:* ${formatNumber(totalCmdL)} (${((totalCmdL / totalM) * 100 || 0).toFixed(1)}%)\n`
        textL += `💬 *Teks biasa:* ${formatNumber(totalM - totalMediaL - totalCmdL)} (${(((totalM - totalMediaL - totalCmdL) / totalM) * 100 || 0).toFixed(1)}%)\n\n`

        // Top command
        var topCmd = Object.entries(stats.commands || {})
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
        if (topCmd.length) {
            textL += `⚙️ *Command terpopuler:*\n`
            topCmd.forEach(([cmd, count], i) => {
                textL += `  ${i + 1}. \`${cmd}\` — ${formatNumber(count)}x\n`
            })
        }

        textL += `\n${FOOTER}`
        return m.reply(textL)
    }

    // ── .resetstats ──
    if (command === 'resetstats') {
        if (!isOwner) return m.reply('Hanya owner yang bisa reset statistik.')
        delete db.data.groupStats[m.chat]
        return m.reply('✅ Statistik grup ini telah direset.')
    }

    return m.reply(
        `📊 *GROUP INTELLIGENCE* 📊\n` +
        `━━━━━━━━━━━━━━━━━━\n\n` +
        `*Command:*\n` +
        `• \`.stats\` — statistik lengkap\n` +
        `• \`.top\` — top 10 kontributor\n` +
        `• \`.active\` — anggota aktif 24 jam\n` +
        `• \`.passive\` — anggota pasif >7 hari\n` +
        `• \`.trend\` — tren mingguan\n` +
        `• \`.leaderboard\` — papan peringkat\n` +
        `• \`.resetstats\` — reset data (owner)\n\n` +
        FOOTER
    )
}

handler.command = /^(stats|top|active|passive|trend|leaderboard|resetstats)$/i
handler.tags = ['group']
handler.help = ['stats', 'top', 'active', 'passive', 'trend', 'leaderboard']
handler.group = true
handler.call = cmdHandler

module.exports = handler
