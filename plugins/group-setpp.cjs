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
        // ✅ PERBAIKAN: cek admin langsung dari metadata
        var meta = await conn.groupMetadata(m.chat).catch(() => null)
        var botIds = [conn.user?.jid, conn.user?.id, conn.user?.lid].filter(Boolean)
        var botIsAdmin = false
        var senderIsAdmin = false
        var senderNum = String(m.sender).split('@')[0].split(':')[0].replace(/\D/g, '')
        if (meta?.participants) {
            botIsAdmin = botIds.some(bid => {
                var bnum = String(bid).split('@')[0].split(':')[0].replace(/\D/g, '')
                return meta.participants.some(p => {
                    if (!p) return false
                    var pnum = String(p.id || '').split('@')[0].split(':')[0].replace(/\D/g, '')
                    var lnum = p.lid ? String(p.lid).split('@')[0].split(':')[0].replace(/\D/g, '') : ''
                    var phnum = p.phoneNumber ? String(p.phoneNumber).split('@')[0].split(':')[0].replace(/\D/g, '') : ''
                    return (pnum === bnum || lnum === bnum || phnum === bnum) && (p.admin === 'admin' || p.admin === 'superadmin')
                })
            })
            senderIsAdmin = meta.participants.some(p => {
                if (!p) return false
                var pnum = String(p.id || '').split('@')[0].split(':')[0].replace(/\D/g, '')
                var lnum = p.lid ? String(p.lid).split('@')[0].split(':')[0].replace(/\D/g, '') : ''
                var phnum = p.phoneNumber ? String(p.phoneNumber).split('@')[0].split(':')[0].replace(/\D/g, '') : ''
                return (pnum === senderNum || lnum === senderNum || phnum === senderNum) && (p.admin === 'admin' || p.admin === 'superadmin')
            })
        }
        if (!botIsAdmin) throw 'Bot bukan admin!'
        if (!senderIsAdmin) throw 'Kamu bukan admin!'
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
