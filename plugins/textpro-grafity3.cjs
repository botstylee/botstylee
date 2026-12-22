var axios = require("axios")
var tp = require("../lib/textpro.cjs")

var handler = async (m, { conn, args, usedPrefix, command }) => {
    var input = args.join(' ')
    if (!input) return conn.reply(m.chat, `ulangi command tadi, lalu coba seperti ini\n${usedPrefix + command} jawi&jawa`, m)

    var parts = input.split(/[&|,]/i).map(v => v.trim())
    var t1 = parts[0] || 'jawi'
    var t2 = parts[1] || 'jawa'

    try {
        await m.reply('tunggu sebentar...')
        var a = await tp("https://textpro.me/create-cool-wall-graffiti-text-effect-online-1009.html", [t1, t2])
        if (!a) return conn.reply(m.chat, 'Gagal membuat gambar. Coba lagi nanti.', m)
        var buffer = await axios.request(a, {
            method: "GET",
            responseType: "arraybuffer",
            headers: { "user-agent": "GoogleBot" }
        })
        await conn.sendFile(m.chat, buffer.data, 'textpro.jpg', 'nih bruh', m)
    } catch (e) {
        console.error('[textpro-grafity3] Error:', e.message)
        await conn.reply(m.chat, 'emror bruh (scraper error)', m)
    }
}

handler.help = ['grafity3 [text]']
handler.tags = ['textpro']
handler.command = /^grafity3$/i
module.exports = handler
