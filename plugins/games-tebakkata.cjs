const fetch = require('node-fetch')

let timeout = 120000
let poin = 1000

let handler = async (m, { conn, usedPrefix }) => {
    if (m.isGroup && !db.data.chats[m.chat]?.game) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan dengan *.enable game*`)
    }

    conn.tebakkata = conn.tebakkata ? conn.tebakkata : {}
    let id = m.chat

    if (id in conn.tebakkata) {
        conn.reply(m.chat, 'Masih ada soal belum terjawab di chat ini', conn.tebakkata[id][0])
        return false
    }

    let src = await (await fetch('https://raw.githubusercontent.com/BochilTeam/database/master/games/tebakkata.json')).json()
    let json = src[Math.floor(Math.random() * src.length)]

    let caption = `
${json.soal}

Timeout *${(timeout / 1000).toFixed(2)} detik*
Ketik ${usedPrefix}teka untuk bantuan
Bonus: ${poin} Exp
`.trim()

    conn.tebakkata[id] = [
        await conn.reply(m.chat, caption, m),
        json, poin,
        setTimeout(() => {
            if (conn.tebakkata[id]) conn.reply(m.chat, `Waktu habis!\nJawabannya adalah *${json.jawaban}*`, conn.tebakkata[id][0])
            delete conn.tebakkata[id]
        }, timeout)
    ]
}

handler.help = ['tebakkata']
handler.tags = ['game']
handler.command = /^tebakkata$/i
handler.group = true

module.exports = handler
