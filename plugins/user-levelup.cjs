var levelling = require('../lib/levelling.cjs')

var handler = async (m, { conn }) => {
    var who = m.sender
    var name = await conn.getName(m.sender).catch(() => 'User')
    var pp = 'https://telegra.ph/file/e891ab641d5d71c70d938.png'
    try { pp = await conn.profilePictureUrl(who, 'image') } catch (e) {}

    var user = (global.db?.data?.users?.[m.sender]) || {}
    if (!user.level) user.level = 0
    if (!user.exp) user.exp = 0
    if (!user.limit) user.limit = 0
    if (!user.coin) user.coin = 0
    if (!user.mp) user.mp = 0
    if (!user.ruby) user.ruby = 0

    var multiplier = global.multiplier || 1
    var { min, xp, max } = levelling.xpRange(user.level, multiplier)

    if (!levelling.canLevelUp(user.level, user.exp, multiplier)) {
        await conn.reply(m.chat, `╭───────[ Level Up ]───────\n│ Nama: *${name}*\n│ Level: *${user.level}*\n│ Exp: ( *${user.exp - min}/${xp}* )\n│ Kurang *${max - user.exp}* Exp lagi levelup!\n╰───────`.trim(), m)
        return
    }

    var before = user.level * 1
    function generateRandomNumber(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min
    }

    while (levelling.canLevelUp(user.level, user.exp, multiplier)) user.level++

    if (before !== user.level) {
        if (user.level < 50) {
            user.exp += generateRandomNumber(50, 1000)
        } else if (user.level > 50 && user.level < 100) {
            user.exp += generateRandomNumber(500, 3000)
        } else {
            user.exp += generateRandomNumber(3000, 10000)
        }

        if (user.level % 30 === 0) {
            user.coin += Math.floor(user.level / 30) * 5
            user.limit += 3 + (Math.floor(user.level / 30) * 2)
            user.mp += 2000 + (Math.floor(user.level / 30) * 3000)
            conn.reply(m.chat, `╭───────[ Level Up ]───────\n│ Nama: *${name}*\n│ Level sebelumnya: *${before}*\n│ Level sekarang: *${user.level}*\n╰───────\n\n╭───────[ Bonus Extra ]───────\n│ limit: + *${3 + (Math.floor(user.level / 30) * 2)}*\n│ coin: + *${Math.floor(user.level / 30) * 5}*\n│ mp: + *${2000 + (Math.floor(user.level / 30) * 3000)}*\n╰───────\n\nBanyak berinteraksi dengan *BOT* semakin mudah naik level!`, m)
        } else if (user.level % 60 === 0) {
            user.ruby += Math.floor(user.level / 60) * 1
            user.coin += Math.floor(user.level / 60) * 8
            user.limit += 8 + (Math.floor(user.level / 60) * 4)
            user.mp += 2000 + (Math.floor(user.level / 60) * 5000)
            conn.reply(m.chat, `╭───────[ Level Up ]───────\n│ Nama: *${name}*\n│ Level sebelumnya: *${before}*\n│ Level sekarang: *${user.level}*\n╰───────\n\n╭───────[ Bonus Extra ]───────\n│ limit: + *${8 + (Math.floor(user.level / 60) * 4)}*\n│ ruby: + *${Math.floor(user.level / 60) * 1}*\n│ coin: + *${Math.floor(user.level / 60) * 8}*\n│ mp: + *${2000 + (Math.floor(user.level / 60) * 5000)}*\n╰───────\n\nBanyak berinteraksi dengan *BOT* semakin mudah naik level!`, m)
        } else {
            user.limit += 3
            user.mp += 1000 + (user.level * 100)
            conn.reply(m.chat, `╭───────[ Level Up ]───────\n│ Nama: *${name}*\n│ Level sebelumnya: *${before}*\n│ Level sekarang: *${user.level}*\n╰───────\n\n╭───────[ Bonus ]───────\n│ limit: + *3*\n│ mp: + *${1000 + (user.level * 100)}*\n╰───────\n\nBanyak berinteraksi dengan *BOT* semakin mudah naik level!\n\n! [ note ]\nDi Level tertentu kamu akan mendapatkan bonus extra!`, m)
        }
    }
}

handler.help = ['levelup']
handler.tags = ['tools']
handler.command = /^levelup$/i
module.exports = handler
