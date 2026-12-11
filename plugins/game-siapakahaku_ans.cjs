var similarity = require('similarity');
var threshold = 0.72

var handler = m => m

handler.all = async function (m) {
    var id = m.chat
    if (!m.quoted || !m.text || !m.quoted.fromMe || !m.quoted.isBaileys) return
    if (!/Ketik.*who|hint/i.test(m.quoted.text || '')) return

    this.siapakahaku = this.siapakahaku ? this.siapakahaku : {}
    if (!(id in this.siapakahaku)) return

    if (m.quoted.id == this.siapakahaku[id][0].id) {
        var json = JSON.parse(JSON.stringify(this.siapakahaku[id][1]))
        if (!global.db.data.users[m.sender]) return

        if (m.text.toLowerCase() == json.jawaban.toLowerCase().trim()) {
            global.db.data.users[m.sender].exp = (global.db.data.users[m.sender].exp || 0) + this.siapakahaku[id][2]
            global.db.data.users[m.sender].money = (global.db.data.users[m.sender].money || 0) + this.siapakahaku[id][2]
            await this.reply(m.chat, `*Benar!*\n+${this.siapakahaku[id][2]} Exp & Money`, m)
            clearTimeout(this.siapakahaku[id][3])
            delete this.siapakahaku[id]
        } else if (similarity(m.text.toLowerCase(), json.jawaban.toLowerCase().trim()) >= threshold) {
            m.reply(`*Dikit Lagi!*`)
        } else {
            m.reply(`*Salah!*`)
        }
    }
}

module.exports = handler
