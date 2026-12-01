let fetch = require('node-fetch')

let timeout = 180000
let poin = 1000

let handler = async (m, { conn, usedPrefix }) => {
    if (m.isGroup && !db.data.chats[m.chat].antiGame) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
    }

    conn.tebakgame = conn.tebakgame ? conn.tebakgame : {}
    let id = m.chat
    
    if (id in conn.tebakgame) {
        conn.reply(m.chat, 'Masih ada soal belum terjawab di chat ini', conn.tebakgame[id][0])
        return false
    }
    
    let src = await (await fetch('https://raw.githubusercontent.com/qisyana/scrape/main/tebakgame.json')).json()
    let json = src[Math.floor(Math.random() * src.length)]
    
    let caption = `
Timeout *${(timeout / 1000).toFixed(2)} detik*
Ketik ${usedPrefix}tega untuk clue
Bonus: ${poin} XP
TiketCoin: 1
    `.trim()
    
    conn.tebakgame[id] = [
        await conn.sendFile(m.chat, json.img, 'tebakgame.jpg', caption, m),
        json, poin,
        setTimeout(() => {
            if (conn.tebakgame[id]) conn.reply(m.chat, `Waktu habis!\nJawabannya adalah *${json.jawaban}*`, conn.tebakgame[id][0])
            delete conn.tebakgame[id]
        }, timeout)
    ]
}

handler.help = ['tebakgame']
handler.tags = ['game']
handler.command = /^tebakgame/i
handler.group = true
module.exports = handler
