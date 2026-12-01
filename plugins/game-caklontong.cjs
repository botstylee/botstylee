var { caklontong } = require('@bochilteam/scraper');

var timeout = 60000
var poin = 4999

var handler = async (m, { conn, usedPrefix }) => {
    // FIX: Tambahkan cek fitur game aktif di grup
    if (m.isGroup && !db.data.chats[m.chat].antiGame) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
    }

    conn.caklontong = conn.caklontong ? conn.caklontong : {}
    var id = m.chat
    
    if (id in conn.caklontong) {
        return conn.reply(m.chat, 'Masih ada soal belum terjawab di chat ini', conn.caklontong[id][0])
    }
    
    var json = await caklontong()
    var caption = `
${json.soal}

Timeout *${(timeout / 1000).toFixed(2)} detik*
Ketik ${usedPrefix}calo untuk bantuan
Bonus: ${poin} XP
`.trim()
    
    conn.caklontong[id] = [
        await conn.reply(m.chat, caption, m), // FIX: pakai conn.reply
        json, poin,
        setTimeout(async () => {
            if (conn.caklontong[id]) await conn.reply(m.chat, `Waktu habis!\nJawabannya adalah *${json.jawaban}*\n${json.deskripsi}`, conn.caklontong[id][0])
            delete conn.caklontong[id]
        }, timeout)
    ]
}

handler.help = ['caklontong']
handler.tags = ['game']
handler.command = /^caklontong/i
handler.group = true // FIX: Wajib grup

module.exports = handler
