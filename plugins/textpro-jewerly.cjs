var axios = require("axios")
var tp = require("../lib/textpro.cjs")

var handler = async (m, { conn, args }) => {
    var txt = args.join(' ')
    if (!txt) return conn.reply(m.chat, 'harap masukan teksnya!!!', m)
    if (txt.length > 15) return conn.reply(m.chat, 'maksimal 15', m)

    var items = [
        "https://textpro.me/online-gold-jewelry-text-effect-884.html",
        "https://textpro.me/create-gold-jewelry-text-effect-online-883.html",
        "https://textpro.me/diamond-text-effect-online-880.html"
    ]
    var url = items[Math.floor(Math.random() * items.length)]

    try {
        await m.reply('tunggu sebentar...')
        var a = await tp(url, txt)
        if (!a) return conn.reply(m.chat, 'Gagal membuat gambar. Coba lagi nanti.', m)
        var buffer = await axios.request(a, {
            method: "GET",
            responseType: "arraybuffer",
            headers: { "user-agent": "GoogleBot" }
        })
        await conn.sendFile(m.chat, buffer.data, 'textpro.jpg', 'nih bruh', m)
    } catch (e) {
        console.error('[textpro-jewerly] Error:', e.message)
        await conn.reply(m.chat, 'emror bruh (scraper error)', m)
    }
}

handler.help = ['jewerly [text]']
handler.tags = ['textpro']
handler.command = /^jewerly$/i
module.exports = handler
