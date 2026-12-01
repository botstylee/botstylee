var handler = m => m

handler.before = async function (m) {
    if (!/^-?[0-9]+(\.[0-9]+)?$/.test(m.text)) return !0
    var id = m.chat
    
    // FIX: Pengaman jika user belum terdaftar
    if (!db.data.users[m.sender]) return !0
    
    this.math = this.math ? this.math : {}
    try {
        if (!(id in this.math) && m.quoted && /^Berapa hasil dari/i.test(m.quoted.text)) return m.reply('Soal itu telah berakhir')
        
        if (id in this.math) {
            var math = JSON.parse(JSON.stringify(this.math[id][1]))
            if (m.text == math.result) {
                db.data.users[m.sender].mp = (db.data.users[m.sender].mp || 0) + math.bonus
                clearTimeout(this.math[id][3])
                delete this.math[id]
                await this.reply(m.chat, `*Jawaban Benar!*\nHadiah: +${math.bonus} MP`, m)
            } else {
                if (--this.math[id][2] == 0) {
                    clearTimeout(this.math[id][3])
                    delete this.math[id]
                    await this.reply(m.chat, `*Kesempatan habis!*\nJawaban: *${math.result}*`, m)
                } else {
                    m.reply(`*Jawaban Salah!*\nMasih ada ${this.math[id][2]} kesempatan`)
                }
            }
        }
    } catch (e) {
        return
    }
    return !0
}

module.exports = handler
