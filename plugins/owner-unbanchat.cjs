var handler = async (m) => {
    if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
    db.data.chats[m.chat].isBanned = false
    m.reply('Done!')
}
handler.help = ['unbanchat']
handler.tags = ['owner']
handler.command = /^unbanchat$/i
handler.owner = true
module.exports = handler
