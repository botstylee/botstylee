var similarity = require('similarity')
var threshold = 0.72
var handler = m => m
handler.before = async function(m) {
	var id = m.chat
	if (!m.quoted || !m.quoted.fromMe || !m.text || !m.quoted.isBaileys || !/Ketik.*hint/i.test(m.quoted.text))
		return !0
	this.tebakgambar = this.tebakgambar ? this.tebakgambar : {}
	if (!(id in this.tebakgambar))
		return conn.reply(m.chat, 'Soal itu telah berakhir', author, m)
	if (m.quoted.id == this.tebakgambar[id][0].id) {
		var isSurrender = /^((me)?nyerah|surr?ender)$/i.test(m.text)
		if (isSurrender) {
			clearTimeout(this.tebakgambar[id][3])
			delete this.tebakgambar[id]
			return conn.reply(m.chat, '*Yah Menyerah :( !*', author, m)
		}
		var json = JSON.parse(JSON.stringify(this.tebakgambar[id][1]))
		// m.reply(JSON.stringify(json, null, '\t'))
		if (m.text.toLowerCase() == json.jawaban.toLowerCase().trim()) {
			db.data.users[m.sender].exp += this.tebakgambar[id][2]
			db.data.users[m.sender].money += this.tebakgambar[id][2]
			conn.reply(m.chat, `*Benar!*\n+${this.tebakgambar[id][2]} Exp & Money`, m)
			clearTimeout(this.tebakgambar[id][3])
			delete this.tebakgambar[id]
		} else if (similarity(m.text.toLowerCase(), json.jawaban.toLowerCase().trim()) >= threshold)
			m.reply(`*Dikit Lagi!*`)
		else
			conn.reply(m.chat, `*Salah!*`, author, m)
	}
	return !0
}
module.exports = handler

var buttonTebakgambar = [
	['tebakgambar', '/tebakgambar']
]
