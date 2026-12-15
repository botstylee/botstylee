// ============================================================
//  user-simimi.cjs — SimSimi via node-simipro
//  HANYA merespons pesan yang diawali "Bot " (dengan spasi).
//  Tidak akan mengganggu command atau pesan biasa.
// ============================================================

var handler = async (m, { conn, text, usedPrefix }) => {
    // ✅ Skip semua command — jangan respons pesan yang diawali prefix
    if (m.isCommand) return
    if (text && /^[.!#/$%?]/.test(text.trim())) return

    // ✅ Skip di grup jika fitur simi tidak aktif
    if (m.isGroup) {
        var chat = db.data.chats?.[m.chat] || {}
        if (chat.simi !== true && chat.simi !== 'true') return
        if (chat.isBanned) return
    }

    // ✅ Skip jika user di-ban
    var user = db.data.users?.[m.sender]
    if (user?.banned) return

    // ✅ Skip jika user mematikan simimi (jika flag ada)
    if (user && user.simimi === false) return

    // ✅ Teks kosong — balas singkat (tidak throw)
    if (!text || !text.trim()) {
        return m.reply('Hai! Saya robot. Ada yang bisa saya bantu? Ketik *#menu* untuk melihat fitur 🗿')
    }

    try {
        // node-simipro (CommonJS)
        var simi = require('node-simipro')

        // simitalk(text, languageCode) — 'id' untuk Bahasa Indonesia
        var res = await simi.simitalk(text.trim(), 'id')
        console.log('[simisimi]', res)

        // Response: { success: true, message: "...", isUnknownResponse: false }
        if (!res || !res.success || res.isUnknownResponse) {
            // ❌ JANGAN kirim "tidak tahu" di grup — hanya di private chat
            if (!m.isGroup) {
                return m.reply('SimSimi tidak tahu jawabannya :(')
            }
            return
        }

        var reply = '*○S I M I* : ' + res.message
        await m.reply(reply)
    } catch (e) {
        console.error('[simisimi] Error:', e?.message || e)

        // ❌ JANGAN spam error ke grup — hanya di private chat
        if (!m.isGroup) {
            return m.reply(`⚠️ *Simi sedang error.*\n\nCoba lagi nanti, atau lapor ke owner @${global.nomorown}`, null, {
                mentions: [global.nomorown + '@s.whatsapp.net']
            })
        }
    }
}

handler.help = ['Bot *teks*']
handler.tags = ['fun', 'game']

// ✅ customPrefix diperketat: HANYA cocok "Bot " di awal pesan
// Tidak akan cocok dengan "robot", "botak", "botol", dll
handler.customPrefix = /^Bot\s/i

// ✅ command = RegExp kosong agar handler dipanggil untuk semua pesan
handler.command = new RegExp

module.exports = handler
