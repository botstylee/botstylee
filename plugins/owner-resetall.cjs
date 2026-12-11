var handler = async (m, { args }) => {
    var lim = args[0] ? parseInt(args[0]) : 10
    var li = args[0] ? parseInt(args[0]) : 5000
    var l = args[0] ? parseInt(args[0]) : 10000
    var list = Object.entries(db.data.users)
    list.forEach(([user, data]) => {
        data.exp = l
        data.money = li
        data.limit = lim
        data.afk = -1
    })
    m.reply('done')
}
handler.help = ['resetkabeh']
handler.tags = ['owner']
handler.command = /^(resetkabeh)$/i
handler.owner = true
module.exports = handler
