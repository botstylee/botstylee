var similarity = require('similarity')
var threshold = 0.72

var handler = m => m

handler.all = async function(m) {
    this.game = this.game ? this.game : {}
    var id = 'family100_' + m.chat
    if (!(id in this.game)) return

    var room = this.game[id]
    if (!m.text) return
    var text = m.text.toLowerCase().replace(/[^\w\s\-]+/, '')
    var isSurrender = /^((me)?nyerah|surr?ender)$/i.test(m.text)

    if (!isSurrender) {
        var index = room.jawaban.indexOf(text)
        if (index < 0) {
            var maxSim = Math.max(...room.jawaban.filter((_, i) => !room.terjawab[i]).map(j => similarity(j, text)))
            if (maxSim >= threshold) m.reply('Dikit lagi!')
            return
        }
        if (room.terjawab[index]) return

        var users = global.db.data.users[m.sender]
        if (!users) return

        room.terjawab[index] = m.sender
        users.exp = (users.exp || 0) + room.winScore
        users.money = (users.money || 0) + room.winScore
    }

    var isWin = room.terjawab.length === room.terjawab.filter(v => v).length

    var caption = `
*Soal:* ${room.soal}
Terdapat *${room.jawaban.length}* jawaban${room.jawaban.find(v => v.includes(' ')) ? `\n(beberapa jawaban terdapat spasi)\n` : ''}
${isWin ? `*SEMUA JAWABAN TERJAWAB*` : isSurrender ? '*MENYERAH!*' : ''}
${Array.from(room.jawaban, (jawaban, index) => {
    return isSurrender || room.terjawab[index] ? `(${index + 1}) ${jawaban} ${room.terjawab[index] ? '@' + room.terjawab[index].split('@')[0] : ''}`.trim() : false
}).filter(v => v).join('\n')}
${isSurrender ? '' : `+${room.winScore} Exp & Money tiap jawaban benar`}
    `.trim()

    var msg = await this.reply(m.chat, caption, null, { mentions: this.parseMention(caption) })
    room.msg = msg
    if (isWin || isSurrender) delete this.game[id]
}

module.exports = handler
