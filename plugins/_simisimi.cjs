// plugins/_simisimi.cjs
// Fitur: Auto-responder AI (Private & Grup) pakai OmegaTech Dola
// - Private: auto-reply tanpa enable
// - Grup: harus enable via .enable simi (admin)

var handler = m => m

// Cooldown per chat agar tidak spam (ms)
var COOLDOWN_MS = 3000
var lastReply = new Map()

// Deteksi prefix command (pakai global.prefix kalau ada, fallback ke default)
function isCommand(text) {
    if (!text) return false
    var prefix = global.prefix
    if (prefix instanceof RegExp) return prefix.test(text)
    if (typeof prefix === 'string' && prefix.length) {
        return text.startsWith(prefix)
    }
    // Fallback default
    return /^[.!#/]/.test(text)
}

handler.all = async function (m) {
    // 1. Abaikan pesan dari bot, pesan tanpa teks, atau pesan dari diri sendiri
    if (m.isBaileys || !m.message || m.fromMe) return
    if (typeof m.text !== 'string' || !m.text.trim()) return

    // 2. Abaikan command
    if (isCommand(m.text)) return

    // 3. Ambil data chat & user (dengan fallback)
    var chat = db.data.chats[m.chat] || {}
    var user = db.data.users[m.sender] || {}

    // 4. Cek status aktif
    //    - Private chat: selalu aktif
    //    - Grup: harus di-enable dulu (chat.simi === true)
    var isPrivate = !m.isGroup
    var isGroupEnabled = m.isGroup && chat.simi === true

    if (!isPrivate && !isGroupEnabled) return

    // 5. Cek banned
    if (chat.isBanned || user.banned) return

    // 6. Cooldown per chat (hindari spam)
    var now = Date.now()
    var last = lastReply.get(m.chat) || 0
    if (now - last < COOLDOWN_MS) return
    lastReply.set(m.chat, now)

    // 7. Proses AI via OmegaTech Dola
    try {
        // Pakai global.axios kalau ada (di-set di main.js), fallback require
        var axios = global.axios || require('axios')

        var res = await axios.get('https://api.omegatech.app/api/ai/Dola', {
            params: {
                action: 'chat',
                prompt: m.text.trim(),
                chatId: m.chat // pakai JID chat sebagai memory ID
            },
            timeout: 30000
        })

        // Cek respons (struktur OmegaTech bisa beda-beda, sesuaikan)
        var reply = res.data?.result || res.data?.message || res.data?.response

        if (reply && typeof reply === 'string' && reply.trim()) {
            // ✅ await + try/catch agar tidak unhandled rejection
            try {
                await m.reply(reply.trim())
            } catch (e) {
                console.error('[simisimi] Gagal kirim reply:', e.message)
            }
        } else {
            console.error('[simisimi] Respons OmegaTech tidak valid:', JSON.stringify(res.data).slice(0, 200))
        }
    } catch (e) {
        console.error('[simisimi] Error:', e.message)
        // Jangan kirim error ke chat, biar nggak spam
    }
}

module.exports = handler
