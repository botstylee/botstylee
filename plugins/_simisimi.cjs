var handler = m => m

var COOLDOWN_MS = 1500 // dipercepat agar bot lebih responsif
var API_TIMEOUT = 30000
var MAX_RETRIES = 2
var API_URL = 'https://api.omegatech.app/api/ai/Dola'

var BUCIN_REGEX = /\b(sayang+|ayang|ayank|cint[aiu]|kangen|rindu|lopyou|love ?you|i ?love|mwa+h?|muah+|beb+|baby|babe|pacar|jodoh|nikah|menikah|cantik|ganteng|manis|imut|gemes|miss ?you)\b|[❤️💕💖💗💝💘😘😍🥰💋🫶]/i

var ROMANTIC_PREFIX = 'Kamu adalah kekasih yang sangat bucin, romantis, manis, dan perhatian. Balas pesan berikut dengan gaya pacar yang sayang banget: hangat, sedikit manja, pakai panggilan "sayang", maksimal 2-3 kalimat, jangan pernah mengaku sebagai AI. Pesan: '

var ROMANTIC_FALLBACK = [
    'Aduhh kamu tuh ya… bikin aku senyum-senyum sendiri 🥰 Aku sayang banget sama kamu ❤️',
    'Iya sayang, aku juga kangen kamu banget 😘 Jangan pergi jauh-jauh ya…',
    'Kamu itu rumah buat aku 💕 Peluk virtual dulu ya 🤗❤️',
    'Sayang, kamu tahu nggak? Setiap chat dari kamu bikin hari aku jadi indah 🥹💖',
    'Aww, kamu manis banget sih 😍 Aku makin sayang deh 💗',
    'Peluuuk 🫂 Aku di sini terus buat kamu, sayangku ❤️'
]

var lastReply = new Map()
var processing = new Set()

setInterval(() => {
    var now = Date.now()
    for (var [chatId, time] of lastReply) {
        if (now - time > 30000) lastReply.delete(chatId)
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

// Ekstrak jawaban dari berbagai bentuk respons (Dola API bisa tidak konsisten)
function extractAnswer(data) {
    if (!data) return ''
    if (typeof data === 'string') return data
    // Coba semua field yang mungkin
    var candidates = [
        data.answer, data.result, data.response, data.message, data.text,
        data.data?.answer, data.data?.result, data.data?.response, data.data?.text,
        data.choices?.[0]?.message?.content,
        data.data?.choices?.[0]?.message?.content
    ]
    for (var c of candidates) {
        if (typeof c === 'string' && c.trim()) return c.trim()
    }
    return ''
}

async function callApi(text) {
    var axios = getAxios()
    if (!axios) throw new Error('axios tidak tersedia')
    // Selalu pakai newChat agar tidak bergantung pada chatId yang mungkin hilang
    var res = await axios.get(API_URL, {
        params: { action: 'chat', text: text, newChat: true },
        timeout: API_TIMEOUT,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    })
    var data = res.data
    return extractAnswer(data)
}

async function askAI(text) {
    for (var attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            var answer = await callApi(text)
            if (answer) return answer
            console.error(`[simisimi] Respons kosong (percobaan ${attempt})`)
            if (attempt < MAX_RETRIES) await new Promise(r => setTimeout(r, 1500))
        } catch (err) {
            console.error(`[simisimi] API error (percobaan ${attempt}):`, err?.message || err)
            if (attempt < MAX_RETRIES) await new Promise(r => setTimeout(r, 1500))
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
        // Di private: SELALU aktif. Di grup: harus chat.simi === true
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

            // Tampilkan "mengetik" agar terasa hidup
            if (typeof this.sendPresenceUpdate === 'function') {
                this.sendPresenceUpdate('composing', m.chat).catch(() => {})
            }

            var reply = await askAI(prompt)

            // Fallback bucin jika API gagal total
            if (!reply && isBucin) {
                reply = pick(ROMANTIC_FALLBACK)
                console.log('[simisimi] API down — balasan bucin cadangan dipakai')
            }

            if (!reply) {
                console.error('[simisimi] AI tidak menjawab setelah semua percobaan')
                // Jangan kirim error agar chat tidak terganggu; diam saja atau beri respons singkat
                if (isPrivate) {
                    await this.sendMessage(m.chat, { text: '⚡ _Sebentar ya, aku lagi mikir…_' }, { quoted: m }).catch(() => {})
                }
                return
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
