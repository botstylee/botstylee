let fetch = require('node-fetch');

let timeout = 180000
let poin = 500
let tiketcoin = 1

let handler = async (m, { conn, usedPrefix }) => {
    if (m.isGroup && !db.data.chats[m.chat].antiGame) {
        // FIX: Ganti throw dengan reply agar user tahu kenapa bot diam
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
    }
    
    conn.asahotak = conn.asahotak ? conn.asahotak : {}
    let id = m.chat
    
    if (id in conn.asahotak) {
        return conn.reply(m.chat, 'Masih ada soal belum terjawab di chat ini', conn.asahotak[id][0])
    }

    let src = await (await fetch('https://raw.githubusercontent.com/ketchupmaze/database/master/games/asahotak.json')).json()
    let json = src[Math.floor(Math.random() * src.length)]
    
    let caption = `
${json.soal}

Timeout *${(timeout / 1000).toFixed(2)} detik*
Ketik ${usedPrefix}ao untuk bantuan
Bonus: ${poin} XP
Tiketcoin: ${tiketcoin} TiketCoin
`.trim()
    
    conn.asahotak[id] = [
        await conn.reply(m.chat, caption, m),
        json, poin,
        setTimeout(() => {
            if (conn.asahotak[id]) conn.reply(m.chat, `Waktu habis!\nJawabannya adalah *${json.jawaban}*`, conn.asahotak[id][0])
            delete conn.asahotak[id]
        }, timeout)
    ]
}

handler.help = ['asahotak']
handler.tags = ['game']
handler.command = /^asahotak/i
handler.group = true

module.exports = handler
