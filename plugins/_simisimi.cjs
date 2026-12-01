// plugins/_simisimi.cjs
// Auto-responder AI (Private & Grup) — OmegaTech Dola
// Private: auto-reply. Grup: harus .enable simi

var handler = m => m

var COOLDOWN_MS = 3000
var API_TIMEOUT = 45000 // Dinaikkan jadi 45 detik karena API AI kadang lambat
var MAX_RETRIES = 2

var lastReply = new Map()
var chatMemory = new Map()

// FIX: Bersihkan memory secara berkala agar tidak memory leak (RAM penuh)
setInterval(() => {
    var now = Date.now()
    for (var [chatId, time] of lastReply) {
        if (now - time > 60000) lastReply.delete(chatId)
    }
    // chatMemory tidak dihapus sembarangan karena menyimpan sesi AI
}, 60000).unref()

function isCommand(text) {
    if (!text) return false
    var prefix = global.prefix
    if (prefix instanceof RegExp) return prefix.test(text)
    if (typeof prefix === 'string' && prefix.length) return text.startsWith(prefix)
    return /^[.!#/]/.test(text)
}

// FIX: Fungsi untuk delay (jeda) sebelum retry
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

        var params = {
            action: 'chat',
            text: m.text.trim()
        }

        var chatId = chatMemory.get(m.chat)
        if (chatId) {
            params.chatId = chatId
        } else {
            params.newChat = true
        }

        var data = null
        var success = false

        // FIX: Loop untuk retry jika API error/timeout
        for (var attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
                var res = await axios.get('https://api.omegatech.app/api/ai/Dola', {
                    params,
                    timeout: API_TIMEOUT,
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
                    }
                })

                data = res.data?.data
                if (data && data.answer) {
                    success = true
                    break // Berhasil, keluar dari loop
                } else {
                    console.error(`[simisimi] Respons kosong (Percobaan ${attempt}):`, JSON.stringify(res.data).slice(0, 200))
                }
            } catch (err) {
                console.error(`[simisimi] API Error (Percobaan ${attempt}):`, err.message)
                if (attempt < MAX_RETRIES) await delay(2000) // Jeda 2 detik sebelum retry
            }
        }

        // Jika setelah retry tetap gagal
        if (!success || !data) {
            console.error('[simisimi] Gagal mendapatkan balasan dari AI setelah retry.')
            // Opsional: Beri tahu user jika di private chat
            if (isPrivate) {
                await this.sendMessage(m.chat, { text: '⚠️ _Maaf, server AI sedang sibuk atau down. Coba lagi nanti._' }, { quoted: m }).catch(() => {})
            }
            return
        }

        if (data.chatId) chatMemory.set(m.chat, data.chatId)

        var reply = data.answer
        if (reply && typeof reply === 'string' && reply.trim()) {
            // FIX: Gunakan this.sendMessage agar lebih stabil di 7.x dibanding m.reply
            try {
                await this.sendMessage(m.chat, { text: reply.trim() }, { quoted: m })
            } catch (e) {
                console.error('[simisimi] Gagal kirim reply (fallback ke m.reply):', e.message)
                try { await m.reply(reply.trim()) } catch (e2) {}
            }
        }
    } catch (e) {
        console.error('[simisimi] Error Utama:', e.message)
    }
}

module.exports = handler
