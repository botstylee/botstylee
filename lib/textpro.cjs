import axios from 'axios'
import * as cheerio from 'cheerio'

const BASE = 'https://textpro.me'

async function textpro(url, texts = []) {
    try {
        if (!url) return null
        if (!Array.isArray(texts)) texts = [texts]
        if (!texts.length || !texts[0]) return null

        const session = axios.create({
            headers: {
                'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'accept-language': 'en-US,en;q=0.9,id;q=0.8'
            },
            timeout: 20000,
            validateStatus: () => true
        })

        const page = await session.get(url)
        if (page.status !== 200) return null

        const $ = cheerio.load(page.data)
        const form = $('form').first()
        if (!form.length) return null

        const action = form.attr('action') || url
        const method = (form.attr('method') || 'POST').toUpperCase()
        const formData = new URLSearchParams()

        form.find('input, textarea, select').each((_, el) => {
            const name = $(el).attr('name')
            if (!name) return
            const type = ($(el).attr('type') || '').toLowerCase()
            if (type === 'submit' || type === 'button' || type === 'file') return
            if (type === 'checkbox' || type === 'radio') {
                if ($(el).attr('checked') !== undefined) {
                    formData.append(name, $(el).attr('value') || 'on')
                }
                return
            }
            const val = $(el).val() ?? $(el).text() ?? ''
            formData.append(name, val)
        })

        const textInputs = form.find('input[type="text"], textarea').toArray()
        for (let i = 0; i < texts.length; i++) {
            const el = textInputs[i]
            if (!el) break
            const name = $(el).attr('name')
            if (name) formData.set(name, texts[i])
        }

        const res = await session.request({
            url: action.startsWith('http') ? action : BASE + action,
            method,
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

        const $$ = cheerio.load(res.data)
        let imgUrl =
            $$('.thumbnail img').attr('src') ||
            $$('.result img').attr('src') ||
            $$('img[src*="user_image"]').attr('src') ||
            $$('a[href*="user_image"]').attr('href') ||
            null

        if (!imgUrl) {
            const match = String(res.data).match(/https?:\/\/[^"'\s]+\/images\/user_image\/[^"'\s]+/)
            if (match) imgUrl = match[0]
        }

        if (!imgUrl) return null

        if (imgUrl.startsWith('/')) imgUrl = BASE + imgUrl
        if (!/^https?:\/\//.test(imgUrl)) imgUrl = BASE + '/' + imgUrl
        return imgUrl
    } catch (e) {
        console.error('[textpro] Error:', e.message)
        return null
    }
}

export default textpro
export { textpro }
