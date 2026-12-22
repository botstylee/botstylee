var { webp2png } = require('../lib/webp2mp4.cjs')

var handler = async (m, { conn, isBotAdmin, isAdmin, isROwner, usedPrefix, command }) => {
    var q = m.quoted ? m.quoted : m
    var mime = (q.msg || q).mimetype || q.mediaType || ''

    if (m.isGroup) {
        if (!isAdmin) throw 'Only admin can use this command'
        if (!isBotAdmin) throw 'Jadiin admin dulu'
    }
    if (!(m.isGroup && isROwner)) throw 'Command Access Denied!!!'

    if (/webp|image/g.test(mime)) {
        var img = await q.download?.()
        if (!img) return m.reply(`Balas gambar/stiker dengan perintah ${usedPrefix + command}`)
        var targetJid = m.isGroup ? m.chat : (conn.user?.id || conn.user?.jid)
        try {
            if (/webp/g.test(mime)) {
                var out = await webp2png(img)
                var buffer = /^https?:\/\//.test(out) ? await global.getbuffer(out) : out
                await conn.updateProfilePicture(targetJid, buffer)
            } else {
                await conn.updateProfilePicture(targetJid, img)
            }
            m.reply('Success change the profile picture ' + (m.isGroup ? 'Group' : 'Bot'))
        } catch (e) {
            m.reply('Gagal update profile picture: ' + (e?.message || e))
        }
    } else {
        m.reply('Kirim gambar atau sticker.')
    }
}
handler.command = ['setpp']
handler.help = ['setpp']
handler.tags = ['group', 'owner']
module.exports = handler
