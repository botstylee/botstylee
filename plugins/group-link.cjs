var handler = async (m, { conn, args }) => {
    var group = m.chat
    if (/^[0-9]{5,16}-?[0-9]+@g\.us$/.test(args[0])) group = args[0]
    if (!/^[0-9]{5,16}-?[0-9]+@g\.us$/.test(group)) throw 'Hanya bisa dibuka di grup'

    var groupMetadata = await conn.groupMetadata(group).catch(() => null)
    if (!groupMetadata) throw 'groupMetadata is undefined'
    if (!groupMetadata.participants) throw 'participants is not defined'

    // ✅ PERBAIKAN: cek bot admin pakai nomor (LID/PN safe)
    var botIds = [conn.user?.jid, conn.user?.id, conn.user?.lid].filter(Boolean)
    var me = null
    for (var bid of botIds) {
        var bnum = String(bid).split('@')[0].split(':')[0].replace(/\D/g, '')
        if (!bnum) continue
        me = groupMetadata.participants.find(p => {
            if (!p) return false
            var pnum = String(p.id || '').split('@')[0].split(':')[0].replace(/\D/g, '')
            var lnum = p.lid ? String(p.lid).split('@')[0].split(':')[0].replace(/\D/g, '') : ''
            var phnum = p.phoneNumber ? String(p.phoneNumber).split('@')[0].split(':')[0].replace(/\D/g, '') : ''
            return pnum === bnum || lnum === bnum || phnum === bnum
        })
        if (me) break
    }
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
