// Join grup via link
var linkRegex = /chat.whatsapp.com\/([0-9A-Za-z]{20,24})( [0-9]{1,3})?/i

var handler = async (m, { conn, text }) => {
    var [_, code, expired] = (text || '').match(linkRegex) || []
    if (!code) throw 'Link invalid'

    try {
        var res = await conn.groupAcceptInvite(code)
        await m.reply(`Berhasil join grup ${res}`)
        if (!db.data.chats[res]) db.data.chats[res] = {}
    } catch (e) {
        console.error('[group-join]', e)
        throw 'Bot tidak dapat masuk menggunakan tautan dari kamu, mungkin kamu telah mengeluarkan bot sebelumnya.'
    }
}

handler.help = ['join *chat.whatsapp.com*']
handler.tags = ['main']
handler.command = ['join']

module.exports = handler
