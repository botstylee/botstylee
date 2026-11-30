// create by https://github.com/botstylee/botstylee
// .gather — kumpulkan resource random, cooldown 6 jam per user

var handler = async (m, { conn }) => {
    var db = global.db
    var core = require('./guild-core.cjs')
    var guild = core.getGuild(db, m.chat)

    if (!guild.name) {
        return conn.reply(m.chat, 'Guild belum dibuat. Ketik .guild dulu.', m)
    }

    core.addMember(db, guild, m.sender, m.pushName || 'Member')

    var now = Date.now()
    var last = guild.lastGather[m.sender] || 0
    var cooldown = 6 * 60 * 60 * 1000 // 6 jam

    if (now - last < cooldown) {
        var sisa = cooldown - (now - last)
        var jam = Math.floor(sisa / 3600000)
        var menit = Math.floor((sisa % 3600000) / 60000)
        return conn.reply(m.chat, `⏳ Kamu sudah gather. Coba lagi dalam *${jam} jam ${menit} menit*.`, m)
    }

    // random resource
    var resources = ['gold', 'wood', 'stone', 'iron', 'food']
    var got = {}
    for (var r of resources) {
        var amount = Math.floor(Math.random() * 50) + 10
        got[r] = amount
        guild.resources[r] += amount
        var member = core.getMember(db, guild, m.sender)
        if (member) member.contributed[r] += amount
    }

    // exp guild
    guild.exp += 50
    if (guild.exp >= core.getGuildLevelExp(guild.level)) {
        guild.exp -= core.getGuildLevelExp(guild.level)
        guild.level += 1
        await conn.reply(m.chat, `🎉 *Guild naik level!* Sekarang level *${guild.level}*`, m)
    }

    guild.lastGather[m.sender] = now

    var text = `✅ *Gather berhasil!*\n\n` +
        `💰 Gold: +${got.gold}\n` +
        `🪵 Wood: +${got.wood}\n` +
        `🪨 Stone: +${got.stone}\n` +
        `⛓️ Iron: +${got.iron}\n` +
        `🍖 Food: +${got.food}\n\n` +
        `📦 *Total Resource Guild:*\n${core.formatResources(guild.resources)}`

    await conn.reply(m.chat, text, m)
}

handler.help = ['gather']
handler.tags = ['guild']
handler.command = /^gather$/i
handler.group = true
handler.cooldown = 21600000 // 6 jam, info saja

module.exports = handler
