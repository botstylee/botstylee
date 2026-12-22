var axios = require("axios")
var tp = require("../lib/textpro.cjs")

var handler = async (m, { conn, args }) => {
    var txt = args.join(' ')
    if (!txt) return conn.reply(m.chat, 'harap masukan teksnya!!!', m)
    if (txt.length > 15) return conn.reply(m.chat, 'maksimal 15', m)

    var items = [
        "https://textpro.me/blue-glitter-text-effect-841.html",
        "https://textpro.me/purple-glitter-text-effect-840.html",
        "https://textpro.me/pink-glitter-text-effect-839.html",
        "https://textpro.me/green-glitter-text-effect-838.html",
        "https://textpro.me/silver-glitter-text-effect-837.html",
        "https://textpro.me/gold-glitter-text-effect-836.html",
        "https://textpro.me/bronze-glitter-text-effect-835.html",
        "https://textpro.me/hexa-golden-text-effect-842.html"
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
        console.error('[textpro-glitter] Error:', e.message)
        await conn.reply(m.chat, 'emror bruh (scraper error)', m)
    }
}

handler.help = ['glitter [text]']
handler.tags = ['textpro']
handler.command = /^glitter$/i
module.exports = handler
