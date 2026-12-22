// Set profile picture grup/bot
var { webp2png } = require('../lib/webp2mp4.cjs')

var handler = async (m, { conn, text, usedPrefix, command, isBotAdmin, isAdmin, isOwner }) => {
    var q = m.quoted ? m.quoted : m
    var mime = (q.msg || q).mimetype || q.mediaType || ''
    if (!/webp|image/g.test(mime)) throw 'Kirim gambar/sticker atau reply gambar/sticker dengan caption #setpp atau #setppgroup'
    var img = await q.download?.()
    if (!img) throw 'Kirim gambar/sticker atau reply gambar/sticker dengan caption #setpp atau #setppgroup'

    var buffer = img
    if (/webp/g.test(mime)) buffer = await webp2png(img)

    if (m.isGroup && /group/.test(command)) {
        if (!isBotAdmin) throw 'Bot bukan admin!'
        if (!isAdmin) throw 'Kamu bukan admin!'
        try {
            await conn.updateProfilePicture(m.chat, buffer)
            m.reply('Sukses update profile picture grup.')
        } catch (e) {
            throw "Can't update profile picture group"
        }
    } else {
        if (!isOwner) throw 'Kamu bukan owner bot'
        try {
            await conn.updateProfilePicture(conn.user.jid, buffer)
            m.reply('Sukses update profile picture bot.')
        } catch (e) {
            throw "Can't update profile picture bot"
        }
    }
}

handler.tags = ['group']
handler.command = handler.help = ['setpp', 'setppgroup']
module.exports = handler
