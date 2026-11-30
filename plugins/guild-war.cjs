// create by https://github.com/botstylee/botstylee
// .war <groupId> — tantang guild lain
// .waraccept — terima tantangan (dari grup penantang)

var handler = async (m, { conn, args, command }) => {
    var db = global.db
    var core = require('./guild-core.cjs')
    var guild = core.getGuild(db, m.chat)

    if (!guild.name) return conn.reply(m.chat, 'Guild belum dibuat. Ketik .guild dulu.', m)

    // ===== WAR ACCEPT =====
    if (command === 'waraccept') {
        if (!guild.warChallenge) return conn.reply(m.chat, 'Tidak ada tantangan war.', m)
        if (!core.canManage(guild, m.sender)) return conn.reply(m.chat, '❌ Hanya leader/officer yang bisa terima war.', m)

        var challengerId = guild.warChallenge.from
        var challenger = db.data.guilds[challengerId]
        if (!challenger) {
            guild.warChallenge = null
            return conn.reply(m.chat, 'Guild penantang tidak ditemukan.', m)
        }

        // hitung kekuatan
        var myPower = guild.troops.infantry * 10 + guild.troops.archer * 15 + guild.troops.cavalry * 20 + guild.level * 50
        var enemyPower = challenger.troops.infantry * 10 + challenger.troops.archer * 15 + challenger.troops.cavalry * 20 + challenger.level * 50

        // random factor
        var myRoll = myPower * (0.8 + Math.random() * 0.4)
        var enemyRoll = enemyPower * (0.8 + Math.random() * 0.4)

        var iWin = myRoll > enemyRoll
        var winner = iWin ? guild : challenger
        var loser = iWin ? challenger : guild

        var loot = {
            gold: Math.floor(loser.resources.gold * 0.3),
            wood: Math.floor(loser.resources.wood * 0.3),
            stone: Math.floor(loser.resources.stone * 0.3),
            iron: Math.floor(loser.resources.iron * 0.3),
            food: Math.floor(loser.resources.food * 0.3)
        }

        for (var k in loot) {
            winner.resources[k] += loot[k]
            loser.resources[k] -= loot[k]
        }

        winner.points += 100
        winner.warsWon += 1
        loser.warsLost += 1
        winner.warChallenge = null
        loser.warChallenge = null

        var text = `⚔️ *WAR SELESAI!*\n\n` +
            `🏆 Pemenang: *${winner.name}*\n` +
            `💀 Kalah: *${loser.name}*\n\n` +
            `📊 Kekuatan:\n` +
            `• ${winner.name}: ${Math.floor(iWin ? myRoll : enemyRoll)}\n` +
            `• ${loser.name}: ${Math.floor(iWin ? enemyRoll : myRoll)}\n\n` +
            `💰 *Loot:*\n${core.formatResources(loot)}`

        await conn.reply(m.chat, text, m)
        return
    }

    // ===== WAR CHALLENGE =====
    if (!core.canManage(guild, m.sender)) return conn.reply(m.chat, '❌ Hanya leader/officer yang bisa menantang war.', m)

    var targetId = (args[0] || '').trim()
    if (!targetId) return conn.reply(m.chat, 'Format: .war <groupId>\nContoh: .war 628123456789-123456@g.us', m)
    if (!targetId.endsWith('@g.us')) return conn.reply(m.chat, 'groupId harus berakhiran @g.us', m)
    if (targetId === m.chat) return conn.reply(m.chat, 'Tidak bisa menantang guild sendiri.', m)

    var target = db.data.guilds[targetId]
    if (!target || !target.name) return conn.reply(m.chat, 'Guild target belum terdaftar.', m)

    target.warChallenge = {
        from: m.chat,
        fromName: guild.name,
        at: Date.now()
    }

    await conn.reply(m.chat, `⚔️ Tantangan war dikirim ke *${target.name}*.\nMereka harus ketik *.waraccept* untuk menerima.`, m)

    // notifikasi ke grup target (kalau bot ada di sana)
    try {
        await conn.sendMessage(targetId, {
            text: `⚔️ *TANTANGAN WAR!*\n\nGuild *${guild.name}* menantang guild kalian!\n\nKetik *.waraccept* untuk menerima (leader/officer).\nKetik *.war* untuk lihat info.`
        })
    } catch (e) {
        await conn.reply(m.chat, `⚠️ Bot tidak bisa kirim notifikasi ke grup target. Pastikan bot ada di grup itu.`, m)
    }
}

handler.help = ['war <groupId>', 'waraccept']
handler.tags = ['guild']
handler.command = /^(war|waraccept)$/i
handler.group = true
handler.admin = true

module.exports = handler
