var similarity = require('similarity')
var threshold = 0.72

var handler = m => m
handler.before = async function (m) {
    var id = m.chat
    if (!m.quoted || !m.quoted.fromMe) return !0
    if (!this.tebakgambar || !(id in this.tebakgambar)) return !0

    var quotedText = typeof m.quoted.text === 'string'
        ? m.quoted.text
        : (m.quoted.text?.text || m.quoted.text?.conversation || '')
    if (!/Ketik.*hint/i.test(quotedText)) return !0
    if (m.quoted.id != this.tebakgambar[id][0].id) return !0

    var isSurrender = /^((me)?nyerah|surr?ender)$/i.test(m.text)
    if (isSurrender) {
        clearTimeout(this.tebakgambar[id][3])
        var jawabanSurr = this.tebakgambar[id]?.[1]?.jawaban || '...'
        delete this.tebakgambar[id]
        await this.sendMessage(m.chat, {
            text: `😔 *Yah Menyerah :(*\n\nJawabannya adalah *${jawabanSurr}*\n\n_Ketik #tebakgambar untuk main lagi._`
        }, { quoted: m })
        return !0
    }

    var json = this.tebakgambar[id][1]
    var jawaban = String(json.jawaban || '').toLowerCase().trim()
    var input = String(m.text || '').toLowerCase().trim()

    if (!jawaban || !input) return !0

    if (input === jawaban) {
        db.data.users[m.sender].exp += this.tebakgambar[id][2]
        await this.sendMessage(m.chat, {
            text: `✅ *Benar!*\n+${this.tebakgambar[id][2]} XP\n\n_Ketik #tebakgambar untuk main lagi._`
        }, { quoted: m })
        clearTimeout(this.tebakgambar[id][3])
        delete this.tebakgambar[id]
    } else if (similarity(input, jawaban) >= threshold) {
        m.reply(`*Dikit Lagi!*`)
    } else {
        await this.sendMessage(m.chat, {
            text: `❌ *Salah!*\n\n_Ketik #hint untuk hint, atau *nyerah* untuk menyerah._`
        }, { quoted: m })
    }
    return !0
}

module.exports = handler
