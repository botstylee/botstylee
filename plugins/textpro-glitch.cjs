var tp = require("../lib/textpro.cjs")
var axios = require("axios")

var handler = async (m, {
	conn,
	args,
	usedPrefix,
	command
}) => {
	var input = args.join(' ')
	var [txt1, txt2] = input.split('|').map(v => v.trim())

	if (!txt1 || !txt2) {
		return conn.reply(m.chat, `gunakan command seperti ini\n*Contoh*:\n${usedPrefix + command} benni|ganteng`, m)
	}
	if (txt1.length > 35 || txt2.length > 35) {
		return conn.reply(m.chat, 'maksimal 35 karakter per teks', m)
	}

	try {
		await m.reply('tunggu sebentar...')

		var a = await tp("https://textpro.me/create-a-glitch-text-effect-online-free-1026.html", [txt1, txt2])
		console.log('[textpro-glitch] URL hasil:', a)

		if (!a) return conn.reply(m.chat, 'Gagal membuat gambar, coba lagi.', m)

		var buffer = await axios.request(a, {
			method: "GET",
			responseType: "arraybuffer",
			headers: {
				"user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
			}
		})
		console.log('[textpro-glitch] Status download:', buffer.status)

		await conn.sendFile(m.chat, buffer.data, 'textpro.jpg', 'nih bruh', m)
	} catch (e) {
		console.error('[textpro-glitch] Error:', e.message)
		await conn.reply(m.chat, 'Gagal memproses, coba lagi nanti.', m)
	}
}

handler.help = ['glitch [teks]|[text2]']
handler.tags = ['textpro']
handler.command = /^glitch$/i

module.exports = handler
