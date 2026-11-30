var axios = require('axios')
var cheerio = require('cheerio')

var BASE = 'https://textpro.me'

async function textpro(url, texts) {
    try {
        if (!url) return null
        if (!Array.isArray(texts)) texts = [texts]
        if (!texts.length || !texts[0]) return null

        var session = axios.create({
            headers: {
                'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'accept-language': 'en-US,en;q=0.9,id;q=0.8'
            },
            timeout: 20000,
            validateStatus: function () { return true }
        })

        var page = await session.get(url)
        if (page.status !== 200) return null

        var $ = cheerio.load(page.data)
        var form = $('form').first()
        if (!form.length) return null

        var action = form.attr('action') || url
        var method = (form.attr('method') || 'POST').toUpperCase()
        var formData = new URLSearchParams()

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

        var textInputs = form.find('input[type="text"], textarea').toArray()
        for (var i = 0; i < texts.length; i++) {
            var el = textInputs[i]
            if (!el) break
            var name = $(el).attr('name')
            if (name) formData.set(name, texts[i])
        }

        var res = await session.request({
            url: action.indexOf('http') === 0 ? action : BASE + action,
            method: method,
            data: method === 'GET' ? undefined : formData.toString(),
            params: method === 'GET' ? Object.fromEntries(formData) : undefined,
            headers: method === 'GET' ? {} : {
                'content-type': 'application/x-www-form-urlencoded',
                'referer': url,
                'origin': BASE
            },
            maxRedirects: 5
        })

        if (res.status !== 200) return null

        var $$ = cheerio.load(res.data)
        var imgUrl =
            $$('.thumbnail img').attr('src') ||
            $$('.result img').attr('src') ||
            $$('img[src*="user_image"]').attr('src') ||
            $$('a[href*="user_image"]').attr('href') ||
            null

        if (!imgUrl) {
            var match = String(res.data).match(/https?:\/\/[^"'\s]+\/images\/user_image\/[^"'\s]+/)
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
