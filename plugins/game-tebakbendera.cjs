var handler = async (m, { conn, usedPrefix }) => {
    if (m.isGroup && !db.data.chats[m.chat]?.game) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan dengan *.enable game*`)
    }

    conn.tebakbendera = conn.tebakbendera ? conn.tebakbendera : {}
    var { tebakbendera } = await import('@bochilteam/scraper')
    var id = m.chat
    if (id in conn.tebakbendera) return conn.reply(m.chat, 'Masih ada soal', conn.tebakbendera[id][0])

    var json = await tebakbendera()
    var caption = `Tebak bendera: ${json.soal}\n\nTimeout 120s\nKetik ${usedPrefix}tebe untuk bantuan\nBonus: 1000 XP`
    conn.tebakbendera[id] = [
        await conn.reply(m.chat, caption, m),
        json, 1000,
        setTimeout(() => {
            if (conn.tebakbendera[id]) conn.reply(m.chat, `Waktu habis! Jawaban: *${json.name}*`, conn.tebakbendera[id][0])
            delete conn.tebakbendera[id]
        }, 120000)
    ]
}
handler.help = ['tebakbendera']
handler.tags = ['game']
handler.command = /^tebakbendera/i
handler.group = true
module.exports = handler
