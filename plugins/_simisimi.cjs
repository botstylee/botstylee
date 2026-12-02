// plugins/_simisimi.cjs
var handler = m => m

var COOLDOWN_MS = 3000
var API_TIMEOUT = 45000
var MAX_RETRIES = 2

var lastReply = new Map()
var chatMemory = new Map()

setInterval(() => {
    var now = Date.now()
    for (var [chatId, time] of lastReply) {
        if (now - time > 60000) lastReply.delete(chatId)
    }
}, 60000).unref()

function isCommand(text) {
    if (!text) return false
    var prefix = global.prefix
    if (prefix instanceof RegExp) return prefix.test(text)
    if (typeof prefix === 'string' && prefix.length) return text.startsWith(prefix)
    return /^[.!#/]/.test(text)
}

var delay = (ms) => new Promise(resolve => setTimeout(resolve, ms))

handler.all = async function (m) {
    try {
        if (m.isBaileys || !m.message || m.fromMe) return
        if (typeof m.text !== 'string' || !m.text.trim()) return
        if (isCommand(m.text)) return

        var database = global.db
        if (!database || !database.data) return

        var chat = database.data.chats?.[m.chat] || {}
        var user = database.data.users?.[m.sender] || {}

        var isPrivate = !m.isGroup
        var isGroupEnabled = m.isGroup && chat.simi === true
        if (!isPrivate && !isGroupEnabled) return

        if (chat.isBanned || user.banned) return

        var now = Date.now()
        var last = lastReply.get(m.chat) || 0
        if (now - last < COOLDOWN_MS) return
        lastReply.set(m.chat, now)

        var axios = global.axios
        if (!axios) {
            console.error('[simisimi] global.axios tidak tersedia')
            return
        }

        var params = { action: 'chat', text: m.text.trim() }
        var chatId = chatMemory.get(m.chat)
        if (chatId) {
            params.chatId = chatId
        } else {
            params.newChat = true
        }

        var data = null
        var apiSuccess = false

        // Loop retry HANYA untuk API AI
        for (var attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
                var res = await axios.get('https://api.omegatech.app/api/ai/Dola', {
                    params,
                    timeout: API_TIMEOUT,
                    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
                })
                data = res.data?.data
                if (data && data.answer) {
                    apiSuccess = true
                    break
                } else {
                    console.error(`[simisimi] Respons kosong (Percobaan ${attempt}):`, JSON.stringify(res.data).slice(0, 200))
                }
            } catch (err) {
                console.error(`[simisimi] API Error (Percobaan ${attempt}):`, err.message)
                if (attempt < MAX_RETRIES) await delay(2000)
            }
        }

        // Jika API AI benar-benar gagal, baru laporkan error AI
        if (!apiSuccess || !data) {
            console.error('[simisimi] Gagal mendapatkan balasan dari AI setelah retry.')
            if (isPrivate) {
                // Di sini baru laporkan masalah AI
                await this.sendMessage(m.chat, { text: '⚠️ _Maaf, server AI sedang sibuk atau down. Coba lagi nanti._' }, { quoted: m }).catch(() => {})
            }
            return
        }

        if (data.chatId) chatMemory.set(m.chat, data.chatId)

        var reply = data.answer
        if (reply && typeof reply === 'string' && reply.trim()) {
            // === PERUBAHAN UTAMA: Jika pengiriman gagal, laporkan error Baileys, jangan salahkan AI ===
            try {
                await this.sendMessage(m.chat, { text: reply.trim() }, { quoted: m })
            } catch (sendError) {
                // Di sini cetak error Baileys yang sebenarnya, misalnya Connection Closed
                console.error('[simisimi] ❌ Gagal mengirim balasan (ini masalah koneksi Baileys, bukan AI):', sendError.message)
                // Anda bisa menambahkan logika reconnect di sini, atau beri tahu user "koneksi bermasalah"
                // Misalnya:
                // await m.reply('⚠️ Koneksi WhatsApp sedang bermasalah, pesan gagal dikirim.').catch(() => {})
                
                // Jika masih ingin mencoba m.reply sebagai fallback, bisa dibiarkan, tapi catat error-nya
                try { await m.reply(reply.trim()) } catch (e2) {
                    console.error('[simisimi] ❌ Fallback m.reply juga gagal:', e2.message)
                }
            }
        }
    } catch (e) {
        console.error('[simisimi] Error Utama:', e.message)
    }
}

module.exports = handler
