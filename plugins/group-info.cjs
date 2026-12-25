var handler = async (m, { conn, participants, groupMetadata }) => {
    var profil = global.profil || 'https://telegra.ph/file/24fa902ead26340f3df2c.png'
    var _p = await conn.profilePictureUrl(m.chat, 'image').catch(() => null) || profil
    var pp = /^https?:\/\//.test(_p) ? await getBuffer(_p) : _p

    var chat = db.data.chats[m.chat] || {}
    var { isBanned, welcome, antiLink, grouprental, expired } = chat

    var groupAdmins = participants.filter(p => p.admin)
    // ✅ PERBAIKAN: pakai p.id (bukan p.id.split) yang aman untuk LID/PN
    var listAdmin = groupAdmins.map((v, i) => {
        var jid = v.id || v.lid || v.phoneNumber || v.jid || ''
        var num = String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
        return `${i + 1}. @${num}`
    }).join('\n')
    var owner = groupMetadata.owner || groupAdmins.find(p => p.admin === 'superadmin')?.id || m.chat.split`-`[0] + '@s.whatsapp.net'

    var expiredText = grouprental && expired ? '*Expired Group:*\nExpired: ' + msToDate(expired - new Date() * 1) + '\n' : ''

    var ownerNum = String(owner).split('@')[0].split(':')[0].replace(/\D/g, '')

    var text = `*「 Group Information 」*\n
*ID:* 
${groupMetadata.id}
*Name:* 
${groupMetadata.subject}
*Description:* 
${groupMetadata.desc?.toString() || 'unknown'}
*Total Members:*
${participants.length} Members
*Group Owner:* 
@${ownerNum}
*Group Admins:*
${listAdmin}
${expiredText}
*Group Settings:*
${isBanned ? '✅' : '❌'} Banned
${welcome ? '✅' : '❌'} Welcome
${antiLink ? '✅' : '❌'} AntiLink
`.trim()

    var mentionJids = [...new Set([
        ...groupAdmins.map(v => v.id || v.lid || v.phoneNumber || v.jid).filter(Boolean),
        owner
    ])]

    await conn.reply(m.chat, text, m, {
        contextInfo: {
            mentionedJid: mentionJids,
            externalAdReply: {
                mediaType: 2,
                description: 'info group',
                title: conn.getName ? await conn.getName(m.chat) : groupMetadata.subject,
                mediaUrl: "",
                body: '𓃗𓅜',
                thumbnail: pp,
                sourceUrl: "",
                showAdAttribution: true,
            }
        }
    })
}

async function getBuffer(url) {
    try {
        var res = await global.axios.get(url, { responseType: 'arraybuffer' })
        return Buffer.from(res.data)
    } catch (e) {
        console.error('[group-info] getBuffer:', e.message)
        return global.profil || 'https://telegra.ph/file/24fa902ead26340f3df2c.png'
    }
}

handler.help = ['infogrup']
handler.tags = ['group']
handler.command = /^(gro?upinfo|info(gro?up|gc))$/i
handler.group = true
module.exports = handler

function msToDate(ms) {
    var days = Math.floor(ms / (24 * 60 * 60 * 1000))
    var daysms = ms % (24 * 60 * 60 * 1000)
    var hours = Math.floor(daysms / (60 * 60 * 1000))
    var hoursms = ms % (60 * 60 * 1000)
    var minutes = Math.floor(hoursms / (60 * 1000))
    return days + " Hari " + hours + " Jam " + minutes + " Menit"
}
