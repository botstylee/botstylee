var axios = require("axios")
var tp = require("../lib/textpro.cjs")

var handler = async (m, { conn, args }) => {
    var txt = args.join(' ')
    if (!txt) return conn.reply(m.chat, 'harap masukan teksnya!!!', m)
    if (txt.length > 15) return conn.reply(m.chat, 'maksimal 15', m)

    var items = [
        "https://textpro.me/shiny-metal-text-effect-852.html",
        "https://textpro.me/blue-metal-text-effect-831.html",
        "https://textpro.me/steel-text-effect-online-921.html",
        "https://textpro.me/glossy-blue-metal-text-effect-967.html",
        "https://textpro.me/black-metal-text-effect-829.html",
        "https://textpro.me/metal-rainbow-text-effect-854.html",
        "https://textpro.me/3d-chrome-text-effect-827.html",
        "https://textpro.me/denim-text-effect-online-919.html",
        "https://textpro.me/3d-glowing-metal-text-effect-828.html"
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
        console.error('[textpro-bmarble] Error:', e.message)
        await conn.reply(m.chat, 'emror bruh (scraper error)', m)
    }
}

handler.help = ['marble [text]']
handler.tags = ['textpro']
handler.command = /^marble$/i
module.exports = handler
