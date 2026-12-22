//  Scraper textpro.me
// Create By Benniismael
var axios = require('axios')
var cheerio = require('cheerio')
var fetch = require('node-fetch')

var BASE = 'https://textpro.me'
var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

async function textpro(url, texts) {
    try {
        if (!url) return null
        if (!Array.isArray(texts)) texts = [texts]
        if (!texts.length || !texts[0]) return null

        // 1. Ambil halaman form
        var pageHtml = ''
        try {
            var page = await axios.get(url, {
                headers: {
                    'user-agent': UA,
                    'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                    'accept-language': 'en-US,en;q=0.9,id;q=0.8'
                },
                timeout: 20000,
                validateStatus: function (s) { return s >= 200 && s < 400 }
            })
            pageHtml = page.data
        } catch (e) {
            try {
                var pageFetch = await fetch(url, {
                    headers: {
                        'user-agent': UA,
                        'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                        'accept-language': 'en-US,en;q=0.9,id;q=0.8'
                    }
                })
                if (!pageFetch.ok) return null
                pageHtml = await pageFetch.text()
            } catch (e2) {
                return null
            }
        }

        var $ = cheerio.load(pageHtml)
        var form = $('form').first()
        if (!form.length) return null

        var action = form.attr('action') || url
        var method = (form.attr('method') || 'POST').toUpperCase()
        var formData = new URLSearchParams()

        // Ambil semua input dari form
        form.find('input, textarea, select').each(function (_, el) {
            var name = $(el).attr('name')
            if (!name) return
            var type = ($(el).attr('type') || '').toLowerCase()
            if (type === 'submit' || type === 'button' || type === 'file') return
            if (type === 'checkbox' || type === 'radio') {
                if ($(el).attr('checked') !== undefined) {
                    formData.append(name, $(el).attr('value') || 'on')
                }
                return
            }
            var val = $(el).val() != null ? $(el).val() : ($(el).text() || '')
            formData.append(name, val)
        })

        // Isi semua text input dengan texts[i]
        var textInputs = form.find('input[type="text"], textarea').toArray()
        for (var i = 0; i < textInputs.length; i++) {
            var el = textInputs[i]
            var name = $(el).attr('name')
            if (name && texts[i] !== undefined && texts[i] !== '') {
                formData.set(name, texts[i])
            }
        }

        var fullActionUrl = action.indexOf('http') === 0 ? action : BASE + action

        // 2. Kirim form (POST/GET)
        var resHtml = ''
        try {
            var res = await axios.request({
                url: fullActionUrl,
                method: method,
                data: method === 'GET' ? undefined : formData.toString(),
                params: method === 'GET' ? Object.fromEntries(formData) : undefined,
                headers: method === 'GET' ? {
                    'user-agent': UA,
                    'referer': url
                } : {
                    'content-type': 'application/x-www-form-urlencoded',
                    'referer': url,
                    'origin': BASE,
                    'user-agent': UA
                },
                maxRedirects: 5,
                timeout: 20000,
                validateStatus: function (s) { return s >= 200 && s < 400 }
            })
            resHtml = res.data
        } catch (e) {
            try {
                var resFetch = await fetch(fullActionUrl, {
                    method: method,
                    body: method === 'GET' ? undefined : formData.toString(),
                    headers: method === 'GET' ? {} : {
                        'content-type': 'application/x-www-form-urlencoded',
                        'referer': url,
                        'origin': BASE,
                        'user-agent': UA
                    },
                    redirect: 'follow'
                })
                resHtml = await resFetch.text()
            } catch (e2) {
                return null
            }
        }

        // 3. Ekstrak URL gambar hasil
        var $$ = cheerio.load(resHtml)
        var imgUrl =
            $$('.thumbnail img').attr('src') ||
            $$('.result img').attr('src') ||
            $$('img[src*="user_image"]').attr('src') ||
            $$('a[href*="user_image"]').attr('href') ||
            null

        if (!imgUrl) {
            var match = String(resHtml).match(/https?:\/\/[^"'\s]+\/images\/user_image\/[^"'\s]+/)
            if (match) imgUrl = match[0]
        }

        if (!imgUrl) return null

        if (imgUrl.charAt(0) === '/') imgUrl = BASE + imgUrl
        if (!/^https?:\/\//.test(imgUrl)) imgUrl = BASE + '/' + imgUrl

        return imgUrl
    } catch (e) {
        console.error('[textpro] Error:', e.message)
        return null
    }
}

module.exports = textpro
module.exports.textpro = textpro
