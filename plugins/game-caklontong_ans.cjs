const similarity = require('similarity');
const threshold = 0.72

let handler = m => m

handler.all = async function (m) {
    let id = m.chat
    if (!m.quoted || !m.quoted.fromMe || !m.quoted.isBaileys) return
    if (!m.text || !/Ketik.*calo/i.test(m.quoted.text || '')) return
    if (/.*(calo|bantuan)/i.test(m.text)) return

    this.caklontong = this.caklontong ? this.caklontong : {}
    if (!(id in this.caklontong)) return

    if (m.quoted.id == this.caklontong[id][0].id) {
        let json = JSON.parse(JSON.stringify(this.caklontong[id][1]))
        if (m.text.toLowerCase() == json.jawaban.toLowerCase().trim()) {
            let user = global.db.data.users[m.sender]
            if (user) user.exp = (user.exp || 0) + this.caklontong[id][2]
            await this.reply(m.chat, `*Benar!* +${this.caklontong[id][2]} XP\n${json.deskripsi || ''}`, m)
            clearTimeout(this.caklontong[id][3])
            delete this.caklontong[id]
        } else if (similarity(m.text.toLowerCase(), json.jawaban.toLowerCase().trim()) >= threshold) {
            m.reply(`*Dikit Lagi!*`)
        } else {
            m.reply(`*Salah!*`)
        }
    }
}

handler.exp = 0
module.exports = handler
