var handler = m => m

handler.all = async function (m) {
    var id = m.chat
    if (!m.quoted || !m.quoted.fromMe || !m.text || !m.quoted.isBaileys) return
    if (!/Ketik.*teki/i.test(m.quoted.text || '')) return

    this.tebakkimia = this.tebakkimia ? this.tebakkimia : {}
    if (!(id in this.tebakkimia)) return

    if (m.quoted.id == this.tebakkimia[id][0].id) {
        var json = JSON.parse(JSON.stringify(this.tebakkimia[id][1]))
        if (!global.db.data.users[m.sender]) return

        if (m.text.toLowerCase() == json.nama.toLowerCase().trim()) {
            global.db.data.users[m.sender].money = (global.db.data.users[m.sender].money || 0) + this.tebakkimia[id][2]
            global.db.data.users[m.sender].exp = (global.db.data.users[m.sender].exp || 0) + this.tebakkimia[id][2]
            m.reply(`*Benar!*\nhadiah: ${this.tebakkimia[id][2]} money & exp\n\nnama: *${json.nama}*\nlambang: *${json.lambang}*\nnomor atom: *${json.nomer_atom}*`)
            clearTimeout(this.tebakkimia[id][3])
            delete this.tebakkimia[id]
        } else if (m.text.toLowerCase().endsWith(json.nama.split` `[1])) {
            m.reply(`*Dikit Lagi!*`)
        } else {
            m.reply(`*Salah!*`)
        }
    }
}

handler.exp = 6
module.exports = handler
