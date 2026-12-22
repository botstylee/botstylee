var handler = async (m, { conn, text, participants }) => {
    if (!text) return m.reply('Masukkan nomor yang ingin ditambahkan.\nContoh: `.oadd 6281234567890,6289876543210`')

    var baileys = await import('@whiskeysockets/baileys')
    var { getBinaryNodeChild, getBinaryNodeChildren } = baileys
    var fetch = require('node-fetch')

    var _participants = (participants || []).map(user => user.id)
    var users = (await Promise.all(
        text.split(',')
            .map(v => v.replace(/[^0-9]/g, ''))
            .filter(v => v.length > 4 && v.length < 20 && !_participants.includes(v + '@s.whatsapp.net'))
            .map(async v => {
                var [result] = await conn.onWhatsApp(v + '@s.whatsapp.net').catch(() => [])
                return [v, result]
            })
    )).filter(v => v[1]?.exists).map(v => v[0] + '@s.whatsapp.net')

    if (!users.length) return m.reply('Tidak ada nomor valid yang bisa ditambahkan.')

    var response = await conn.query({
        tag: 'iq',
        attrs: { type: 'set', xmlns: 'w:g2', to: m.chat },
        content: users.map(jid => ({
            tag: 'add',
            attrs: {},
            content: [{ tag: 'participant', attrs: { jid } }]
        }))
    })
    var pp = await conn.profilePictureUrl(m.chat).catch(() => null)
    var jpegThumbnail = pp ? await (await fetch(pp)).buffer() : Buffer.alloc(0)
    var add = getBinaryNodeChild(response, 'add')
    if (!add) return m.reply('Gagal mendapatkan response add.')
    var participant = getBinaryNodeChildren(add, 'participant')
    for (var user of participant.filter(item => item.attrs.error == 403)) {
        var jid = user.attrs.jid
        var content = getBinaryNodeChild(user, 'add_request')
        if (!content) continue
        var invite_code = content.attrs.code
        var invite_code_exp = content.attrs.expiration
        var teks = `Mengundang @${jid.split('@')[0]} menggunakan invite...`
        m.reply(teks, null, { mentions: conn.parseMention(teks) })
        await conn.sendGroupV4Invite(m.chat, jid, invite_code, invite_code_exp, await conn.getName(m.chat), 'Invitation to join my WhatsApp group', jpegThumbnail)
    }
}

handler.help = ['add', '+'].map(v => 'o' + v + ' @user')
handler.tags = ['owner']
handler.command = /^(oadd|o\+)$/i
handler.owner = true
handler.group = true
handler.botAdmin = true
module.exports = handler
