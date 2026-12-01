var similarity = require('similarity')
var threshold = 0.72

var handler = m => m

handler.before = async function(m) {
    var id = m.chat
    if (!m.quoted || !m.quoted.fromMe || !m.text || !m.quoted.isBaileys || !/Ketik.*hint/i.test(m.quoted.text)) return !0
    
    this.tebakgambar = this.tebakgambar ? this.tebakgambar : {}
    if (!(id in this.tebakgambar)) return this.reply(m.chat, 'Soal itu telah berakhir', m)
    
    if (m.quoted.id == this.tebakgambar[id][0].id) {
        var isSurrender = /^((me)?nyerah|surr?ender)$/i.test(m.text)
        if (isSurrender) {
            clearTimeout(this.tebakgambar[id][3])
            delete this.tebakgambar[id]
            return this.reply(m.chat, '*Yah Menyerah :( !*', m)
        }
        
        if (!global.db.data.users[m.sender]) return !0 // FIX: Cegah error user
        
        var json = JSON.parse(JSON.stringify(this.tebakgambar[id][1]))
        if (m.text.toLowerCase() == json.jawaban.toLowerCase().trim()) {
            global.db.data.users[m.sender].exp += this.tebakgambar[id][2]
            global.db.data.users[m.sender].money += this.tebakgambar[id][2]
            this.reply(m.chat, `*Benar!*\n+${this.tebakgambar[id][2]} Exp & Money`, m)
            clearTimeout(this.tebakgambar[id][3])
            delete this.tebakgambar[id]
        } else if (similarity(m.text.toLowerCase(), json.jawaban.toLowerCase().trim()) >= threshold) {
            m.reply(`*Dikit Lagi!*`)
        } else {
            this.reply(m.chat, `*Salah!*`, m)
        }
    }
    return !0
}

module.exports = handler
