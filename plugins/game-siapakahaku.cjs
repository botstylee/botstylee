var timeout = 120000
var poin = 3000

var handler = async (m, { conn, usedPrefix }) => {
    // FIX: Tambahkan cek fitur game aktif di grup
    if (m.isGroup && !db.data.chats[m.chat].antiGame) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
    }

    conn.siapakahaku = conn.siapakahaku ? conn.siapakahaku : {}
    var { siapakahaku } = await import('@bochilteam/scraper')
    
    var id = m.chat
    if (id in conn.siapakahaku) {
        conn.reply(m.chat, 'Masih ada soal belum terjawab di chat ini', conn.siapakahaku[id][0])
        return false
    }
    
    var json = await siapakahaku()
    var caption = `
Siapakah aku? ${json.soal}
Timeout *${(timeout / 1000).toFixed(2)} detik*
Ketik ${usedPrefix}who untuk bantuan
Bonus: ${poin} Exp & Money
`.trim()
    
    conn.siapakahaku[id] = [
        await conn.reply(m.chat, caption, m),
        json, poin,
        setTimeout(() => {
            if (conn.siapakahaku[id]) conn.reply(m.chat, `Waktu habis!\nJawabannya adalah *${json.jawaban}*`, conn.siapakahaku[id][0])
            delete conn.siapakahaku[id]
        }, timeout)
    ]
}

handler.help = ['siapakahaku']
handler.tags = ['game']
handler.command = /^siapa(kah)?aku/i
handler.group = true // FIX: Wajib grup

module.exports = handler
