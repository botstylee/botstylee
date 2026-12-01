var timeout = 60000
var poin = 2000
var poin_lose = 500

var handler = async (m, { conn, usedPrefix }) => {
    if (!db.data.chats[m.chat].antiGame) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
    }

    conn.suit = conn.suit ? conn.suit : {}
    if (Object.values(conn.suit).find(room => room.id.startsWith('suit') && [room.p, room.p2].includes(m.sender))) {
        return m.reply('Selesaikan suit mu yang sebelumnya')
    }
    
    if (!m.mentionedJid[0]) {
        return m.reply(`_Siapa yang ingin kamu tantang?_\nTag orangnya.. Contoh\n\n${usedPrefix}suit @${global.nomorown}`, m.chat, {
            mentions: conn.parseMention('@' + global.nomorown)
        })
    }
    
    if (Object.values(conn.suit).find(room => room.id.startsWith('suit') && [room.p, room.p2].includes(m.mentionedJid[0]))) {
        return m.reply(`Orang yang kamu tantang sedang bermain suit bersama orang lain :(`)
    }

    var id = 'suit_' + new Date() * 1
    var caption = `
_*SUIT PvP*_

@${m.sender.split`@`[0]} menantang @${m.mentionedJid[0].split`@`[0]} untuk bermain suit

Silahkan @${m.mentionedJid[0].split`@`[0]} 
`.trim()
    
    conn.suit[id] = {
        chat: await conn.reply(m.chat, caption, m, { mentions: conn.parseMention(caption) }),
        id: id,
        p: m.sender,
        p2: m.mentionedJid[0],
        status: 'wait',
        waktu: setTimeout(() => {
            if (conn.suit[id]) conn.reply(m.chat, `_Waktu suit habis_`, m)
            delete conn.suit[id]
        }, timeout),
        poin,
        poin_lose,
        timeout
    }
}

handler.tags = ['game']
handler.help = ['suitpvp', 'suit2'].map(v => v + ' @tag')
handler.command = /^suit(pvp|2)$/i
handler.group = true
handler.level = 20

module.exports = handler
