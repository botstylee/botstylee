var { family100 } = require('@bochilteam/scraper');
const winScore = 4999

async function handler(m) {
    if (m.isGroup && !db.data.chats[m.chat]?.game) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan dengan *.enable game*`)
    }

    this.game = this.game ? this.game : {}
    let id = 'family100_' + m.chat

    if (id in this.game) {
        return this.reply(m.chat, 'Masih ada kuis yang belum terjawab di chat ini', this.game[id].msg)
    }

    const json = await family100()
    let caption = `
*Soal:* ${json.soal}
Terdapat *${json.jawaban.length}* jawaban${json.jawaban.find(v => v.includes(' ')) ? `\n(beberapa jawaban terdapat spasi)\n` : ''}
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
handler.group = true

module.exports = handler
