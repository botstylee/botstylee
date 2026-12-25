var handler = async (m, { conn, args, participants }) => {
    var text = args.join` ` || "halo"
    // ✅ PERBAIKAN: ambil JID dari semua field
    var users = participants
        .map(u => u.id || u.lid || u.phoneNumber || u.jid)
        .filter(Boolean)
    users = [...new Set(users)]

    var list = users.map(v => {
        var num = String(v).split('@')[0].split(':')[0].replace(/\D/g, '')
        return '@' + num
    }).join('\n❖ ')

    conn.reply(m.chat, '*「 TAG ALL 」*\n' + 'Message:' + `*${text}*` + '\n\n❖ ' + list, null, {
        mentions: users
    })
}

handler.help = ['tagall']
handler.tags = ['group']
handler.command = /^tagall$/i
handler.group = true
handler.admin = true
module.exports = handler
