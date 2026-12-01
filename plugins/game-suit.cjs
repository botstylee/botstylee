var pilihan = ['batu', 'gunting', 'kertas']
var Case = str => str[0].toUpperCase() + str.slice(1).toLowerCase()

var handler = async (m, { text, usedPrefix }) => {
    // FIX: Tambah cek fitur game aktif di grup
    if (m.isGroup && !db.data.chats[m.chat].antiGame) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
    }

    var salah = `Pilihan yang tersedia Gunting, Kertas, Batu\n\n*Contoh* : ${usedPrefix}suit gunting\n`
    if (!text) return m.reply(salah)
    if (!pilihan.includes(text.toLowerCase())) return m.reply(salah)

    var suitP1 = pilihan.indexOf(text.toLowerCase())
    var suitPC = Math.floor(Math.random() * 3)
    var kamu = Case(pilihan[suitP1])
    var bot = Case(pilihan[suitPC])
    var state = `Kamu: ${kamu}\nBot: ${bot}`
    
    // FIX: Pastikan user punya database
    if (!db.data.users[m.sender]) return m.reply('Kamu belum terdaftar di database.')
    var user = db.data.users[m.sender]
    
    if (user.money < 1000) return m.reply('money kamu gak cukup untuk bermain game ini, di butuhkan minimal 1000 money')

    if (suitP1 === suitPC) {
        user.money += 1000
        m.reply(`*Kita Seri*\n\n${state}\n\nPoin (±) 1000 money`)
    } else if ((suitP1 + 1) % 3 === suitPC) {
        user.money += 1500
        m.reply(`*Kamu Menang*\n\n${state}\n\nPoin (+)1500 money`)
    } else if ((suitP1 - 1) % 3 === suitPC) {
        user.money -= 900
        m.reply(`*Kamu Kalah*\n\n${state}\n\nPoin (-)900 money`)
    } else {
        m.reply('Terjadi kesalahan')
    }
}

handler.help = ['suit [gunting|batu|kertas]']
handler.tags = ['game']
handler.command = /^suit$/i
handler.group = true // FIX: Wajib grup

module.exports = handler
