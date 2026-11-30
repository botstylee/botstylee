var similarity = require('similarity')
var threshold = 0.72

var handler = m => m
handler.before = async function (m) {
    var id = m.chat
    if (!m.quoted || !m.quoted.fromMe) return !0
    if (!this.siapakahaku || !(id in this.siapakahaku)) return !0

    var quotedText = typeof m.quoted.text === 'string'
        ? m.quoted.text
        : (m.quoted.text?.text || m.quoted.text?.conversation || '')
    if (!/Ketik.*who|hint/i.test(quotedText)) return !0
    if (m.quoted.id != this.siapakahaku[id][0].id) return !0

    var json = this.siapakahaku[id][1]
    var jawaban = String(json.jawaban || '').toLowerCase().trim()
    var input = String(m.text || '').toLowerCase().trim()

    if (!jawaban || !input) return !0

    if (input === jawaban) {
        db.data.users[m.sender].exp += this.siapakahaku[id][2]
        await this.sendMessage(m.chat, {
            text: `✅ *Benar!*\n+${this.siapakahaku[id][2]} XP\n\n_Ketik #siapakahaku untuk main lagi._`
        }, { quoted: m })
        clearTimeout(this.siapakahaku[id][3])
        delete this.siapakahaku[id]
    } else if (similarity(input, jawaban) >= threshold) {
        m.reply(`*Dikit Lagi!*`)
    } else {
        m.reply(`*Salah!*`)
    }
    return !0
}

module.exports = handler
