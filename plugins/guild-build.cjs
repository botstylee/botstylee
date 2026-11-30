// create by https://github.com/botstylee/botstylee
// .build markas — upgrade markas (butuh resource)
// .build barrack — upgrade barrack (butuh gold)

var handler = async (m, { conn, args }) => {
    var db = global.db
    var core = require('./guild-core.cjs')
    var guild = core.getGuild(db, m.chat)

    if (!guild.name) return conn.reply(m.chat, 'Guild belum dibuat. Ketik .guild dulu.', m)
    if (!core.canManage(guild, m.sender)) return conn.reply(m.chat, '❌ Hanya leader/officer yang bisa build.', m)

    var target = (args[0] || '').toLowerCase()
    if (!target) return conn.reply(m.chat, 'Format: .build <markas|barrack>', m)

    var cost = {}
    var newLevel = guild.level + 1

    if (target === 'markas') {
        cost = { wood: 100 * newLevel, stone: 100 * newLevel, iron: 50 * newLevel }
        if (guild.level >= 10) return conn.reply(m.chat, 'Markas sudah level max (10).', m)
    } else if (target === 'barrack') {
        cost = { gold: 200 * newLevel }
    } else {
        return conn.reply(m.chat, 'Pilihan: markas / barrack', m)
    }

    // cek resource
    for (var k in cost) {
        if ((guild.resources[k] || 0) < cost[k]) {
            return conn.reply(m.chat, `❌ Resource kurang. Butuh:\n${Object.entries(cost).map(([k, v]) => `${k}: ${v}`).join('\n')}`, m)
        }
    }

    // potong resource
    for (var k in cost) guild.resources[k] -= cost[k]

    if (target === 'markas') {
        guild.level += 1
        guild.exp = 0
        await conn.reply(m.chat, `🏰 *Markas diupgrade!*\nSekarang level *${guild.level}*.`, m)
    } else {
        guild.barrackLevel = (guild.barrackLevel || 1) + 1
        await conn.reply(m.chat, `⚔️ *Barrack diupgrade!*\nSekarang level *${guild.barrackLevel}*.`, m)
    }
}

handler.help = ['build <markas|barrack>']
handler.tags = ['guild']
handler.command = /^build$/i
handler.group = true
handler.admin = true

module.exports = handler
