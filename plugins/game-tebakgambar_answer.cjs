var similarity = require('similarity')
var threshold = 0.72

var handler = m => m

handler.all = async function(m) {
    var id = m.chat
    if (!m.quoted || !m.quoted.fromMe || !m.text || !m.quoted.isBaileys) return
    if (!/Ketik.*hint/i.test(m.quoted.text || '')) return

    this.tebakgambar = this.tebakgambar ? this.tebakgambar : {}
    if (!(id in this.tebakgambar)) return

    if (m.quoted.id == this.tebakgambar[id][0].id) {
        var isSurrender = /^((me)?nyerah|surr?ender)$/i.test(m.text)
        if (isSurrender) {
            clearTimeout(this.tebakgambar[id][3])
            delete this.tebakgambar[id]
            return this.reply(m.chat, '*Yah Menyerah :( !*', m)
        }

        if (!global.db.data.users[m.sender]) return
        var json = JSON.parse(JSON.stringify(this.tebakgambar[id][1]))
        if (m.text.toLowerCase() == json.jawaban.toLowerCase().trim()) {
            global.db.data.users[m.sender].exp = (global.db.data.users[m.sender].exp || 0) + this.tebakgambar[id][2]
            global.db.data.users[m.sender].money = (global.db.data.users[m.sender].money || 0) + this.tebakgambar[id][2]
            this.reply(m.chat, `*Benar!*\n+${this.tebakgambar[id][2]} Exp & Money`, m)
            clearTimeout(this.tebakgambar[id][3])
            delete this.tebakgambar[id]
        } else if (similarity(m.text.toLowerCase(), json.jawaban.toLowerCase().trim()) >= threshold) {
            m.reply(`*Dikit Lagi!*`)
        } else {
            this.reply(m.chat, `*Salah!*`, m)
        }
    }
}

module.exports = handler
