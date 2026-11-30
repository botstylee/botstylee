// plugins/_simisimi.cjs
// Auto-responder AI (Private & Grup) — OmegaTech Dola
// Private: auto-reply. Grup: harus .enable simi

var handler = m => m

var COOLDOWN_MS = 3000
var lastReply = new Map()
var chatMemory = new Map() // simpan chatId per chat untuk memory

function isCommand(text) {
    if (!text) return false
    var prefix = global.prefix
    if (prefix instanceof RegExp) return prefix.test(text)
    if (typeof prefix === 'string' && prefix.length) return text.startsWith(prefix)
    return /^[.!#/]/.test(text)
}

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

        // ✅ Perbaikan: langsung pakai global.axios (sudah di-set di main.js)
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

        var res = await axios.get('https://api.omegatech.app/api/ai/Dola', {
            params,
            timeout: 30000
        })

        var data = res.data?.data
        if (!data) {
            console.error('[simisimi] Respons tidak valid:', JSON.stringify(res.data).slice(0, 300))
            return
        }

        if (data.chatId) chatMemory.set(m.chat, data.chatId)

        var reply = data.answer
        if (reply && typeof reply === 'string' && reply.trim()) {
            try {
                await m.reply(reply.trim())
            } catch (e) {
                console.error('[simisimi] Gagal kirim reply:', e.message)
            }
        }
    } catch (e) {
        console.error('[simisimi] Error:', e.message)
    }
}

module.exports = handler
