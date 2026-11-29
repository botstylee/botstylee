// plugins/_simisimi.cjs
// Fitur: Auto-responder AI (Private & Grup) pakai OmegaTech Dola
// - Private: auto-reply tanpa enable
// - Grup: harus enable via .enable simi (admin)

var handler = m => m
handler.all = async function (m) {
    // 1. Abaikan pesan dari bot, pesan tanpa teks, atau pesan dari diri sendiri
    if (m.isBaileys || !m.message || m.fromMe || !m.text) return

    // 2. Abaikan command (sesuaikan prefix dengan bot kamu)
    var prefix = /^[.!#/]/
    if (prefix.test(m.text)) return

    // 3. Ambil data chat & user (dengan fallback)
    var chat = db.data.chats[m.chat] || {}
    var user = db.data.users[m.sender] || {}

    // 4. Cek status aktif
    //    - Private chat: selalu aktif (default ON)
    //    - Grup: harus di-enable dulu (chat.simi === true)
    var isPrivate = !m.isGroup
    var isGroupEnabled = m.isGroup && chat.simi === true

    // Jika bukan private dan bukan grup yang di-enable, jangan balas
    if (!isPrivate && !isGroupEnabled) return

    // 5. Cek banned
    if (chat.isBanned || user.banned) return

    // 6. Proses AI via OmegaTech Dola
    try {
        var axios = require('axios')

        // Panggil endpoint Dola
        // Dokumentasi: action=chat, prompt, chatId (untuk memory)
        var res = await axios.get('https://api.omegatech.app/api/ai/Dola', {
            params: {
                action: 'chat',
                prompt: m.text,
                chatId: m.chat // pakai JID chat sebagai memory ID
            },
            timeout: 30000
        })

        // Cek respons (struktur OmegaTech bisa beda-beda, sesuaikan)
        var reply = res.data?.result || res.data?.message || res.data?.response

        if (reply && typeof reply === 'string') {
            await m.reply(reply)
        } else {
            console.error('[simisimi] Respons OmegaTech tidak valid:', res.data)
        }
    } catch (e) {
        console.error('[simisimi] Error:', e.message)
        // Jangan kirim error ke chat, biar nggak spam
    }
}

module.exports = handler
