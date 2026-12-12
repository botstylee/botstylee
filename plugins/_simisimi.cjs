var handler = m => m

var COOLDOWN_MS = 1500
var API_TIMEOUT = 60000 // naikkan jadi 60 detik
var MAX_RETRIES = 2
var RETRY_DELAY = 3000

// Daftar API AI — dicoba berurutan sampai ada yang berhasil
var AI_APIS = [
    {
        name: 'Dola',
        url: 'https://api.omegatech.app/api/ai/Dola',
        params: (text) => ({ action: 'chat', text, newChat: true }),
        extract: (data) => data?.data?.answer || data?.answer || data?.result || data?.response || data?.message || data?.text || data?.data?.result || data?.data?.response || ''
    },
    {
        name: 'YanzBotz',
        url: 'https://api.yanzbotz.my.id/api/ai/chatgpt',
        params: (text) => ({ text }),
        extract: (data) => data?.result || data?.answer || data?.response || data?.message || ''
    },
    {
        name: 'BetaBotz',
        url: 'https://api.betabotz.eu.org/api/ai/chatgpt',
        params: (text) => ({ text, apikey: 'BetaBotz123' }),
        extract: (data) => data?.result || data?.answer || data?.response || data?.message || ''
    },
    {
        name: 'Llama',
        url: 'https://api.yanzbotz.my.id/api/ai/llama',
        params: (text) => ({ text }),
        extract: (data) => data?.result || data?.answer || data?.response || data?.message || ''
    }
]

var BUCIN_REGEX = /\b(sayang+|ayang|ayank|cint[aiu]|kangen|rindu|lopyou|love ?you|i ?love|mwa+h?|muah+|beb+|baby|babe|pacar|jodoh|nikah|menikah|cantik|ganteng|manis|imut|gemes|miss ?you)\b|[❤️💕💖💗💝💘😘😍🥰💋🫶]/i

var ROMANTIC_PREFIX = 'Kamu adalah kekasih yang sangat bucin, romantis, manis, dan perhatian. Balas pesan berikut dengan gaya pacar yang sayang banget: hangat, sedikit manja, pakai panggilan "sayang", maksimal 2-3 kalimat, jangan pernah mengaku sebagai AI. Pesan: '

var ROMANTIC_FALLBACK = [
    'Aduhh kamu tuh ya… bikin aku senyum-senyum sendiri 🥰 Aku sayang banget sama kamu ❤️',
    'Iya sayang, aku juga kangen kamu banget 😘 Jangan pergi jauh-jauh ya…',
    'Kamu itu rumah buat aku 💕 Peluk virtual dulu ya 🤗❤️',
    'Sayang, kamu tahu nggak? Setiap chat dari kamu bikin hari aku jadi indah 🥹💖',
    'Aww, kamu manis banget sih 😍 Aku makin sayang deh 💗',
    'Peluuuk 🫂 Aku di sini terus buat kamu, sayangku ❤️',
    'Kamu + aku = selamanya, ya? 😘💍',
    'Jangan gitu dong… aku jadi makin jatuh cinta 🥰💘'
]

var GENERIC_FALLBACK = [
    'Hmm, aku lagi agak lambat mikir nih. Coba tanya lagi ya 😊',
    'Maaf ya, aku lagi sibuk sebentar. Nanti aku balas lagi ya 🙏',
    'Waduh, sinyal aku lagi jelek. Coba lagi sebentar lagi ya 😅',
    'Aku dengar kok, cuma lagi bingung mau jawab apa. Hehe 😄',
    'Sebentar ya, aku lagi loading… 🌀'
]

var lastReply = new Map()
var processing = new Set()
var failedApis = new Map() // name -> timestamp gagal terakhir

setInterval(() => {
    var now = Date.now()
    for (var [chatId, time] of lastReply) {
        if (now - time > 30000) lastReply.delete(chatId)
    }
    for (var [apiName, time] of failedApis) {
        if (now - time > 5 * 60 * 1000) failedApis.delete(apiName)
    }
}, 60000).unref()

function isCommand(text) {
    if (!text) return false
    var prefix = global.prefix
    if (prefix instanceof RegExp) return prefix.test(text)
    if (typeof prefix === 'string' && prefix.length) return text.startsWith(prefix)
    return /^[.!#/]/.test(text)
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)] }

function getAxios() {
    if (global.axios) return global.axios
    try { global.axios = require('axios'); return global.axios } catch (e) { return null }
}

async function callApi(api, text) {
    var axios = getAxios()
    if (!axios) throw new Error('axios tidak tersedia')
    var res = await axios.get(api.url, {
        params: api.params(text),
        timeout: API_TIMEOUT,
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/plain, */*'
        }
    })
    var answer = api.extract(res.data)
    if (typeof answer === 'string') answer = answer.trim()
    return answer || ''
}

async function askAI(text) {
    // Urutkan API: yang belum pernah gagal didahulukan
    var now = Date.now()
    var apis = [...AI_APIS].sort((a, b) => {
        var aFailed = failedApis.get(a.name) || 0
        var bFailed = failedApis.get(b.name) || 0
        return aFailed - bFailed
    })

    for (var api of apis) {
        for (var attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
                console.log(`[simisimi] Mencoba ${api.name} (percobaan ${attempt})...`)
                var answer = await callApi(api, text)
                if (answer) {
                    console.log(`[simisimi] ✅ ${api.name} berhasil`)
                    failedApis.delete(api.name)
                    return answer
                }
                console.warn(`[simisimi] ${api.name} jawaban kosong`)
                if (attempt < MAX_RETRIES) await new Promise(r => setTimeout(r, RETRY_DELAY))
            } catch (err) {
                var errMsg = err?.message || String(err)
                console.error(`[simisimi] ❌ ${api.name} gagal (percobaan ${attempt}): ${errMsg}`)
                // Tandai API ini gagal
                failedApis.set(api.name, Date.now())
                if (attempt < MAX_RETRIES) await new Promise(r => setTimeout(r, RETRY_DELAY))
            }
        }
    }
    return null
}

handler.all = async function(m) {
    try {
        if (m.isBaileys || !m.message || m.fromMe) return
        if (typeof m.text !== 'string' || !m.text.trim()) return
        if (isCommand(m.text)) return

        var database = global.db
        if (!database || !database.data) return

        var chat = (database.data.chats && database.data.chats[m.chat]) || {}
        var user = (database.data.users && database.data.users[m.sender]) || {}

        var isPrivate = !m.isGroup
        if (!isPrivate && chat.simi !== true) return
        if (chat.isBanned || user.banned) return

        if (processing.has(m.chat)) return

        var now = Date.now()
        var last = lastReply.get(m.chat) || 0
        if (now - last < COOLDOWN_MS) return

        processing.add(m.chat)
        try {
            var text = m.text.trim()
            var isBucin = BUCIN_REGEX.test(text)
            var prompt = isBucin ? ROMANTIC_PREFIX + text : text

            if (typeof this.sendPresenceUpdate === 'function') {
                this.sendPresenceUpdate('composing', m.chat).catch(() => {})
            }

            var reply = await askAI(prompt)

            if (!reply && isBucin) {
                reply = pick(ROMANTIC_FALLBACK)
                console.log('[simisimi] API down — balasan bucin cadangan dipakai')
            }

            if (!reply) {
                console.error('[simisimi] Semua API gagal')
                // Fallback generik agar bot tidak diam total
                if (isPrivate) {
                    reply = pick(GENERIC_FALLBACK)
                } else {
                    return
                }
            }

            await this.sendMessage(m.chat, { text: reply }, { quoted: m })
            lastReply.set(m.chat, Date.now())
        } finally {
            processing.delete(m.chat)
        }
    } catch (e) {
        console.error('[simisimi] Error utama:', e?.message || e)
    }
}

module.exports = handler
