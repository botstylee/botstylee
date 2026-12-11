const similarity = require('similarity')
const threshold = 0.72

let handler = m => m

handler.all = async function (m) {
    let id = m.chat
    if (!m.quoted || !m.quoted.fromMe || !m.quoted.isBaileys) return
    if (!/Ketik.*tebe/i.test(m.quoted.text || '')) return

    this.tebakbendera = this.tebakbendera ? this.tebakbendera : {}
    if (!(id in this.tebakbendera)) return

    if (m.quoted.id == this.tebakbendera[id][0].id) {
        let json = JSON.parse(JSON.stringify(this.tebakbendera[id][1]))
        if (['.tebe', 'Bantuan', ''].includes(m.text)) return
        if (!global.db.data.users[m.sender]) return

        if (m.text.toLowerCase() == json.name.toLowerCase()) {
            global.db.data.users[m.sender].exp = (global.db.data.users[m.sender].exp || 0) + this.tebakbendera[id][2]
            await this.reply(m.chat, `*Benar!* +${this.tebakbendera[id][2]} XP`, m)
            clearTimeout(this.tebakbendera[id][3])
            delete this.tebakbendera[id]
        } else if (similarity(m.text.toLowerCase(), json.name.toLowerCase().trim()) >= threshold) {
            m.reply(`*Dikit Lagi!*`)
        } else {
            m.reply(`*Salah!*`)
        }
    }
}

handler.exp = 0
module.exports = handler
