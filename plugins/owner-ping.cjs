var handler = async (m, { conn }) => {
    var startTime = moment(Date.now())
    await m.reply('*p i n g . . .*')

    var _muptime
    if (process.send) {
        process.send('uptime')
        _muptime = await new Promise(resolve => {
            process.once('message', resolve)
            setTimeout(() => resolve(0), 1000)
        }) * 1000
    }

    var endTime = moment(Date.now())
    var speedResponse = endTime.diff(startTime)
    await delay(500)

    var botJid = conn.user?.id || conn.user?.jid || ''
    var selfMode = db.data.settings?.[botJid]?.self || false
    var isBanned = db.data.chats?.[m.chat]?.isBanned || false

    // ✅ RAM usage yang aman
    var ramUsage = process.memoryUsage().rss
    var ramFormatted
    try {
        ramFormatted = typeof ramUsage.getSize === 'function'
            ? ramUsage.getSize().formatted
            : formatBytes(ramUsage)
    } catch (e) {
        ramFormatted = formatBytes(ramUsage)
    }

    // ✅ Runtime yang aman
    var runtimeStr = '-'
    if (_muptime && typeof _muptime === 'number' && _muptime > 0) {
        var seconds = Math.floor(_muptime / 1000)
        var days = Math.floor(seconds / 86400)
        var hours = Math.floor(seconds / 3600) % 24
        var minutes = Math.floor(seconds / 60) % 60
        var secs = seconds % 60
        runtimeStr = (days ? `${days} hari ` : '') + `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    }

    await m.reply(
        `*pong, ${speedResponse} ms.*\n\n` +
        `*[ s t a t u s ]*\n` +
        `*[ public mode ]* ${selfMode ? '❌' : '☑'}\n` +
        `*[ ram usage ]* ${ramFormatted}\n` +
        `*[ runtime ]* ${runtimeStr}\n\n` +
        `*[ c h a t s ]*\n` +
        `*[ isBanned ]* ${isBanned ? '☑' : '❌'}`
    )
}

// ✅ Helper format bytes jika getSize tidak tersedia
function formatBytes(bytes) {
    if (!bytes || bytes < 0) return '0 B'
    var units = ['B', 'KB', 'MB', 'GB', 'TB']
    var i = 0
    while (bytes >= 1024 && i < units.length - 1) {
        bytes /= 1024
        i++
    }
    return bytes.toFixed(2) + ' ' + units[i]
}

handler.command = ['ping']
handler.help = ['ping']
handler.tags = ['info']
module.exports = handler
