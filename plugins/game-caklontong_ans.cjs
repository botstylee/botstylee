var similarity = require('similarity')
var threshold = 0.72

var handler = m => m
handler.before = async function (m) {
    var id = m.chat
    if (!m.quoted || !m.quoted.fromMe) return !0
    if (!this.caklontong || !(id in this.caklontong)) return !0

    var quotedText = typeof m.quoted.text === 'string'
        ? m.quoted.text
        : (m.quoted.text?.text || m.quoted.text?.conversation || '')
    if (!/Ketik.*calo/i.test(quotedText)) return !0
    if (m.quoted.id != this.caklontong[id][0].id) return !0

    var json = this.caklontong[id][1]
    var jawaban = String(json.jawaban || '').toLowerCase().trim()
    var input = String(m.text || '').toLowerCase().trim()

    if (!jawaban || !input) return !0

    if (input === jawaban) {
        db.data.users[m.sender].exp += this.caklontong[id][2]
        await this.reply(m.chat, `*Benar!* +${this.caklontong[id][2]} XP\n${json.deskripsi}\n\nKetik .caklontong untuk soal baru`, m)
        clearTimeout(this.caklontong[id][3])
        delete this.caklontong[id]
    } else if (similarity(input, jawaban) >= threshold) {
        m.reply(`*Dikit Lagi!*`)
    } else {
        m.reply(`*Salah!*`)
    }
    return !0
}

module.exports = handler
