var axios = require('axios')
var cheerio = require('cheerio')

var handler = async (m, { conn, text }) => {
    var teks = text ? text : (m.quoted && m.quoted.text ? m.quoted.text : m.text)
    if (!teks || !teks.trim()) {
        return conn.reply(m.chat, 'Harap masukkan teksnya!\nContoh: .attp Halo Dunia', m)
    }
    if (teks.length > 100) {
        return conn.reply(m.chat, 'Teks terlalu panjang (maks 100 karakter).', m)
    }

    await m.reply('Tunggu sebentar, sedang membuat sticker...')

    var stiker
    try {
        stiker = await attp(teks)
    } catch (e) {
        console.error('[attp] Error:', e.message)
        return conn.reply(m.chat, 'Gagal membuat sticker. Coba lagi nanti.', m)
    }

    if (!stiker) {
        return conn.reply(m.chat, 'Gagal membuat sticker.', m)
    }

    try {
        await conn.sendMessage(m.chat, { sticker: stiker }, { quoted: m })
    } catch (e) {
        console.error('[attp] Gagal kirim sticker:', e.message)
        await conn.reply(m.chat, 'Sticker gagal dikirim.', m)
    }
}

handler.help = ['attp *teks*']
handler.tags = ['sticker']
handler.command = /^attp$/i
handler.limit = true

module.exports = handler

async function attp(text) {
    var getid = await axios.get('https://id.bloggif.com/text', {
        headers: {
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'accept-language': 'id-ID,id;q=0.9,en;q=0.8'
        },
        timeout: 15000
    })

    var $ = cheerio.load(getid.data)
    var action = $('form').attr('action')
    if (!action) throw new Error('Form action tidak ditemukan')

    var formData = new URLSearchParams()
    formData.append('target', '1')
    formData.append('text', text)
    formData.append('glitter_id', String(Math.floor(Math.random() * 2821)))
    formData.append('font_id', 'lucida_sans_demibold_roman')
    formData.append('size', '50')
    formData.append('bg_color', 'FFFFFF')
    formData.append('transparent', '1')
    formData.append('border_color', '000000')
    formData.append('border_width', '2')
    formData.append('shade_color', '000000')
    formData.append('shade_width', '1')
    formData.append('angle', '0')
    formData.append('text_align', 'center')

    var response = await axios.post(`https://id.bloggif.com${action}`, formData.toString(), {
        headers: {
            'content-type': 'application/x-www-form-urlencoded',
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'referer': 'https://id.bloggif.com/text',
            'origin': 'https://id.bloggif.com'
        },
        timeout: 20000,
        maxRedirects: 5
    })

    var $$ = cheerio.load(response.data)
    var url =
        $$('.box.center > a').attr('href') ||
        $$('a[href*="/attachments/"]').first().attr('href') ||
        $$('img[src*="/attachments/"]').first().attr('src') ||
        $$('a.download').attr('href') ||
        null

    if (!url) {
        var match = response.data.match(/https?:\/\/[^"'\s]+\/attachments\/[^"'\s]+/)
        if (match) url = match[0]
    }

    if (!url) throw new Error('URL hasil tidak ditemukan')

    if (url.startsWith('/')) url = 'https://id.bloggif.com' + url
    if (!/^https?:\/\//.test(url)) url = 'https://id.bloggif.com/' + url

    var imgRes = await axios.get(url, {
        responseType: 'arraybuffer',
        headers: {
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'referer': 'https://id.bloggif.com/text'
        },
        timeout: 20000
    })

    var buffer = Buffer.from(imgRes.data)
    if (!buffer || buffer.length < 1000) throw new Error('Buffer gambar kosong')

    var stickerLib = require('../lib/sticker.cjs')
    if (typeof stickerLib.sticker !== 'function') return buffer

    var stiker = await stickerLib.sticker(buffer, global.packname, global.author)
    if (!stiker) throw new Error('Gagal convert ke sticker')
    return stiker
}
