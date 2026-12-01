// FIX: Path require disesuaikan (mundur 1 folder dari plugins ke lib)
var tp = require("../lib/textpro.cjs")
var axios = require("axios")

var handler = async (m, {
	conn,
	args
}) => {
	var txt = args.join(' ')
	if (!txt) return conn.reply(m.chat, 'harap masukan teksnya!!!', m)
	if (txt.length > 15) return conn.reply(m.chat, 'maksimal 15 karakter', m)

	try {
		await m.reply('tunggu sebentar...')

		// Ambil URL hasil dari textpro
		var a = await tp("https://textpro.me/blood-text-on-the-frosted-glass-941.html", txt)
		
		// FIX: Cek apakah URL berhasil didapatkan. Jika null, hentikan proses.
		if (!a) {
			return conn.reply(m.chat, 'Gagal membuat gambar. Server textpro sedang down atau limit.', m)
		}

		console.log('[textpro] URL hasil:', a)

		// Download gambar hasil
		var buffer = await axios.request(a, {
			method: "GET",
			responseType: "arraybuffer",
			headers: {
				"user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
			},
			timeout: 15000
		})
		
		console.log('[textpro] Status download:', buffer.status)

		// Kirim gambar
		await conn.sendFile(m.chat, buffer.data, 'textpro.jpg', 'nih bruh', m)

	} catch (e) {
		console.error('[textpro-blood] Error:', e.message)
		// FIX: Ganti throw menjadi m.reply agar bot tidak crash/berhenti
		m.reply('emror bruh (scraper error)')
	}
}

handler.help = ['blood [text]']
handler.tags = ['textpro']
handler.command = /^blood$/i

module.exports = handler
