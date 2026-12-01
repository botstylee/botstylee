var { family100 } = require('@bochilteam/scraper');
const winScore = 4999

async function handler(m) {
    // FIX: Tambahkan cek fitur game aktif di grup
    if (m.isGroup && !db.data.chats[m.chat].antiGame) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
    }

    this.game = this.game ? this.game : {}
    let id = 'family100_' + m.chat
    
    if (id in this.game) {
        return this.reply(m.chat, 'Masih ada kuis yang belum terjawab di chat ini', this.game[id].msg)
    }
    
    const json = await family100()
    let caption = `
*Soal:* ${json.soal}
Terdapat *${json.jawaban.length}* jawaban${json.jawaban.find(v => v.includes(' ')) ? `
(beberapa jawaban terdapat spasi)
`: ''}
+${winScore} XP tiap jawaban benar
    `.trim()
    
    this.game[id] = {
        id,
        msg: await this.reply(m.chat, caption, m),
        ...json,
        terjawab: Array.from(json.jawaban, () => false),
        winScore,
    }
}

handler.help = ['family100']
handler.tags = ['game']
handler.command = /^family100$/i
handler.group = true // FIX: Wajib grup

module.exports = handler
