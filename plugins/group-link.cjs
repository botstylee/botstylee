// Link undangan grup
var handler = async (m, { conn, args }) => {
    var group = m.chat
    if (/^[0-9]{5,16}-?[0-9]+@g\.us$/.test(args[0])) group = args[0]
    if (!/^[0-9]{5,16}-?[0-9]+@g\.us$/.test(group)) throw 'Hanya bisa dibuka di grup'

    var groupMetadata = await conn.groupMetadata(group).catch(() => null)
    if (!groupMetadata) throw 'groupMetadata is undefined'
    if (!groupMetadata.participants) throw 'participants is not defined'

    var botJid = conn.user?.jid || conn.user?.id || ''
    var botNum = botJid.split('@')[0].split(':')[0]
    var me = groupMetadata.participants.find(p => {
        var pNum = (p.id || '').split('@')[0].split(':')[0]
        return pNum === botNum
    })
    if (!me) throw 'Aku tidak ada di grup itu :('
    if (!me.admin) throw 'Aku bukan admin T_T'

    var code = await conn.groupInviteCode(group)
    m.reply('https://chat.whatsapp.com/' + code)
}

handler.help = ['linkgroup']
handler.tags = ['group']
handler.command = /^link(gro?up)?$/i
handler.group = true
handler.botAdmin = true

module.exports = handler
