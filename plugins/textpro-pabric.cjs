var axios = require("axios")
var tp = require("../lib/textpro.cjs")

var handler = async (m, { conn, args }) => {
    var txt = args.join(' ')
    if (!txt) return conn.reply(m.chat, 'harap masukan teksnya!!!', m)
    if (txt.length > 15) return conn.reply(m.chat, 'maksimal 15', m)

    try {
        await m.reply('tunggu sebentar...')
        var a = await tp("https://textpro.me/fabric-text-effect-online-964.html", txt)
        if (!a) return conn.reply(m.chat, 'Gagal membuat gambar. Coba lagi nanti.', m)
        var buffer = await axios.request(a, {
            method: "GET",
            responseType: "arraybuffer",
            headers: { "user-agent": "GoogleBot" }
        })
        await conn.sendFile(m.chat, buffer.data, 'textpro.jpg', 'nih bruh', m)
    } catch (e) {
        console.error('[textpro-pabric] Error:', e.message)
        await conn.reply(m.chat, 'emror bruh (scraper error)', m)
    }
}

handler.help = ['pabrik [text]']
handler.tags = ['textpro']
handler.command = /^pabrik$/i
module.exports = handler
