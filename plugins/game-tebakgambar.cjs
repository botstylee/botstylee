var timeout = 120000
var poin = 3000

var handler = async (m, { conn, usedPrefix }) => {
    if (m.isGroup && !db.data.chats[m.chat].antiGame) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
    }

    conn.tebakgambar = conn.tebakgambar ? conn.tebakgambar : {}
    var { tebakgambar } = await import('@bochilteam/scraper')
    var id = m.chat
    
    if (id in conn.tebakgambar) {
        conn.reply(m.chat, 'Masih ada soal belum terjawab di chat ini', conn.tebakgambar[id][0])
        return false
    }
    
    var json = await tebakgambar()
    var caption = `
Timeout *${(timeout / 1000).toFixed(2)} detik*
Ketik ${usedPrefix}hint untuk hint
Bonus: ${poin} Exp & Money
    `.trim()
    
    conn.tebakgambar[id] = [
        // FIX: Ganti conn.reply yang menggunakan 'author' dengan conn.sendFile
        await conn.sendFile(m.chat, json.img, 'tebakgambar.jpg', caption, m),
        json, poin,
        setTimeout(() => {
            if (conn.tebakgambar[id]) conn.reply(m.chat, `Waktu habis!\nJawabannya adalah *${json.jawaban}*`, conn.tebakgambar[id][0])
            delete conn.tebakgambar[id]
        }, timeout)
    ]
}

handler.help = ['tebakgambar']
handler.tags = ['game']
handler.command = /^tebakgambar/i
handler.group = true

module.exports = handler
