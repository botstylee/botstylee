const similarity = require('similarity');
const threshold = 0.72

let handler = m => m

// FIX: handler.all dipanggil setiap pesan, bukan handler.before
handler.all = async function (m) {
    let id = m.chat
    if (!m.quoted || !m.quoted.fromMe || !m.quoted.isBaileys) return
    if (!/Ketik.*ao/i.test(m.quoted.text || '')) return
    if (!m.text) return

    this.asahotak = this.asahotak ? this.asahotak : {}
    if (!(id in this.asahotak)) return

    if (m.quoted.id == this.asahotak[id][0].id) {
        let json = JSON.parse(JSON.stringify(this.asahotak[id][1]))

        if (m.text.toLowerCase() == json.jawaban.toLowerCase().trim()) {
            let user = global.db.data.users[m.sender]
            if (user) {
                user.exp = (user.exp || 0) + this.asahotak[id][2]
                user.tiketcoin = (user.tiketcoin || 0) + 1
            }
            await this.reply(m.chat, `*Benar!*\n+${this.asahotak[id][2]} XP\n+1 TiketCoin`, m)
            clearTimeout(this.asahotak[id][3])
            delete this.asahotak[id]
        } else if (similarity(m.text.toLowerCase(), json.jawaban.toLowerCase().trim()) >= threshold) {
            m.reply(`*Dikit Lagi!*`)
        } else {
            m.reply(`*Salah!*`)
        }
    }
}

handler.exp = 0
module.exports = handler
