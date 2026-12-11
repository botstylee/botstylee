var handler = m => m

handler.all = async function (m, { conn }) {
    var conn2 = this
    conn2.tebakangka = conn2.tebakangka ? conn2.tebakangka : {}
    var id = m.sender
    if (!(id in conn2.tebakangka)) return
    if (!m.text || !/^\d+$/.test(m.text.trim())) return

    var session = conn2.tebakangka[id]
    if (!session) return

    var { json, poin, msg, tot } = session
    var tebak = parseInt(m.text.trim(), 10)

    if (tebak < json.min || tebak > json.max) {
        return conn2.reply(m.chat, `Angka harus di antara *${json.min}* dan *${json.max}*!`, m)
    }

    if (tebak === json.target) {
        clearTimeout(tot)
        delete conn2.tebakangka[id]
        var user = global.db?.data?.users?.[m.sender]
        if (user) {
            if (typeof user.exp !== 'number') user.exp = 0
            user.exp += poin
        }
        return conn2.reply(m.chat, `🎉 *BENAR!*\n\nAngka yang dipikirkan bot adalah *${json.target}*.\nKamu mendapat *${poin} MP*!`, m)
    }

    json.attempt -= 1
    if (json.attempt <= 0) {
        clearTimeout(tot)
        delete conn2.tebakangka[id]
        return conn2.reply(m.chat, `💀 *KESEMPATAN HABIS!*\n\nAngka yang dipikirkan bot adalah *${json.target}*.\nAyo coba lagi 🧢`, m)
    }

    var hint = tebak < json.target ? 'lebih *BESAR*' : 'lebih *KECIL*'
    return conn2.reply(m.chat, `❌ Salah! Angka yang benar ${hint} dari *${tebak}*.\nKesempatan tersisa: *${json.attempt}*`, m)
}

module.exports = handler
