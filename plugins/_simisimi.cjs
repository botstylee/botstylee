// Auto-responder SimSimi (Private & Grup) — Pakai node-simipro
var handler = m => m

var COOLDOWN_MS = 3000
var MAX_RETRIES = 2

var lastReply = new Map()

// Bersihkan memory cooldown berkala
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

        // === IMPORT node-simipro (sesuai dokumentasi resmi) ===
        var simi
        try {
            // Dynamic import untuk ESM, ambil default export
            var simiModule = await import('node-simipro')
            simi = simiModule.default || simiModule
        } catch (e) {
            console.error('[simisimi] Gagal import node-simipro:', e.message)
            return
        }

        if (!simi || typeof simi.simitalk !== 'function') {
            console.error('[simisimi] node-simipro tidak valid, simitalk tidak ditemukan')
            return
        }

        var data = null
        var apiSuccess = false

        // Loop retry untuk API SimSimi
        for (var attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
                // Panggil simitalk: (teks, kode_bahasa)
                // Dokumentasi pakai "bn", tapi coba "en" untuk Inggris
                // "id" mungkin tidak didukung, jadi kita pakai "en" dulu
                var res = await simi.simitalk(m.text.trim(), "en")

                // Log respons mentah untuk debugging
                console.log(`[simisimi] Raw response (attempt ${attempt}):`, JSON.stringify(res))

                // Struktur respons: { success: true, message: "...", isUnknownResponse: false }
                if (res && res.success === true && res.message) {
                    data = { answer: res.message }
                    apiSuccess = true
                    break
                } else {
                    console.error(`[simisimi] Respons tidak valid (Percobaan ${attempt}):`, JSON.stringify(res))
                }
            } catch (err) {
                console.error(`[simisimi] API Error (Percobaan ${attempt}):`, err.message)
                if (attempt < MAX_RETRIES) await delay(2000)
            }
        }

        // Jika API gagal total
        if (!apiSuccess || !data) {
            console.error('[simisimi] Gagal mendapatkan balasan dari SimSimi setelah retry.')
            if (isPrivate) {
                await this.sendMessage(m.chat, { text: '⚠️ _Maaf, server SimSimi sedang sibuk atau down. Coba lagi nanti._' }, { quoted: m }).catch(() => {})
            }
            return
        }

        var reply = data.answer
        if (reply && typeof reply === 'string' && reply.trim()) {
            try {
                await this.sendMessage(m.chat, { text: reply.trim() }, { quoted: m })
            } catch (sendError) {
                // Error ini biasanya masalah koneksi Baileys, bukan API
                console.error('[simisimi] ❌ Gagal mengirim balasan (masalah koneksi Baileys):', sendError.message)
                try { await m.reply(reply.trim()) } catch (e2) {}
            }
        }
    } catch (e) {
        console.error('[simisimi] Error Utama:', e.message)
    }
}

module.exports = handler
