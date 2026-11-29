var handler = m => m
handler.all = async function (m) {
    if (m.isBaileys || !m.message || m.fromMe || !m.text) return
    if (/^[.!#/]/.test(m.text)) return

    var chat = db.data.chats[m.chat] || {}
    var user = db.data.users[m.sender] || {}

    var isPrivate = !m.isGroup
    var isGroupEnabled = m.isGroup && chat.simi === true
    if (!isPrivate && !isGroupEnabled) return
    if (chat.isBanned || user.banned) return

    try {
        var axios = require('axios')
        var res = await axios.get('https://api.omegatech.app/api/ai/Dola', {
            params: {
                action: 'chat',
                prompt: m.text,
                chatId: m.chat
            },
            timeout: 30000
        })

        // ✅ PERBAIKAN: Jawaban ada di res.data.data.answer
        var reply = res.data?.data?.answer

        if (reply && typeof reply === 'string') {
            await m.reply(reply)
        } else {
            console.error('[simisimi] Respons tidak valid:', res.data)
        }
    } catch (e) {
        console.error('[simisimi] Error:', e.message)
    }
}
module.exports = handler
