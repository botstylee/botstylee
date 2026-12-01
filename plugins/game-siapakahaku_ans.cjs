var similarity = require('similarity');
var threshold = 0.72

var handler = m => m

handler.before = async function (m) {
    var id = m.chat
    if (!m.quoted || !m.text || !m.quoted.fromMe || !m.quoted.isBaileys || !/Ketik.*who|hint/i.test(m.quoted.text)) return !0
    
    this.siapakahaku = this.siapakahaku ? this.siapakahaku : {}
    
    // FIX: Gunakan this.reply, bukan conn.reply (karena conn tidak dideklarasikan di scope ini)
    if (!(id in this.siapakahaku)) return this.reply(m.chat, 'Soal itu telah berakhir', m)
    
    if (m.quoted.id == this.siapakahaku[id][0].id) {
        var json = JSON.parse(JSON.stringify(this.siapakahaku[id][1]))
        
        // FIX: Pastikan user ada di database sebelum menambah exp
        if (!db.data.users[m.sender]) return !0 

        if (m.text.toLowerCase() == json.jawaban.toLowerCase().trim()) {
            db.data.users[m.sender].exp += this.siapakahaku[id][2]
            db.data.users[m.sender].money += this.siapakahaku[id][2]
            
            // FIX: Hapus parameter 'author' yang tidak pernah dideklarasikan
            this.reply(m.chat, `*Benar!*\n+${this.siapakahaku[id][2]} Exp & Money`, m)
            
            clearTimeout(this.siapakahaku[id][3])
            delete this.siapakahaku[id]
        } else if (similarity(m.text.toLowerCase(), json.jawaban.toLowerCase().trim()) >= threshold) {
            m.reply(`*Dikit Lagi!*`)
        } else {
            m.reply(`*Salah!*`)
        }
    }
    return !0
}

module.exports = handler
