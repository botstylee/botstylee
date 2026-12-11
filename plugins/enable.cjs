var handler = async (m, {
    conn, usedPrefix, command, args, isOwner, isAdmin, isROwner
}) => {
    var isEnable = /true|enable|(turn)?on|1/i.test(command)
    var type = (args[0] || '').toLowerCase()

    if (!db.data.chats) db.data.chats = {}
    if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
    var chat = db.data.chats[m.chat]

    var botJid = conn.user.jid || conn.user.id
    if (!db.data.settings) db.data.settings = {}
    if (!db.data.settings[botJid]) db.data.settings[botJid] = {}
    var bot = db.data.settings[botJid]

    // Normalisasi JID untuk perbandingan
    function norm(jid) {
        if (!jid) return ''
        var s = String(jid)
        var at = s.split('@')
        if (at.length < 2) return s
        return at[0].split(':')[0] + '@' + at[1]
    }

    // Verifikasi admin via metadata grup dengan normalisasi
    var liveIsAdmin = false
    var liveIsBotAdmin = false
    if (m.isGroup) {
        try {
            var meta = await conn.groupMetadata(m.chat)
            var senderNorm = norm(m.sender)
            var me = meta.participants.find(p => {
                if (!p) return false
                return norm(p.id) === senderNorm || norm(p.lid) === senderNorm || norm(p.phoneNumber) === senderNorm
            })
            liveIsAdmin = me?.admin === 'admin' || me?.admin === 'superadmin'

            var botNorm = norm(botJid)
            var botP = meta.participants.find(p => {
                if (!p) return false
                return norm(p.id) === botNorm || norm(p.lid) === botNorm || norm(p.phoneNumber) === botNorm
            })
            liveIsBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
        } catch (e) {
            liveIsAdmin = false
            liveIsBotAdmin = false
        }
    }
    var canManageGroup = m.isGroup && (liveIsAdmin || isOwner)

    var requireGroupAdmin = () => {
        if (!m.isGroup) { global.dfail('group', m, conn); throw false }
        if (!canManageGroup) { global.dfail('admin', m, conn); throw false }
    }

    var setFlag = (key) => {
        chat[key] = isEnable
        if (isEnable) chat[key + '_enabledBy'] = m.sender
        else delete chat[key + '_enabledBy']
    }

    switch (type) {
        case 'welcome':
            requireGroupAdmin()
            if (chat.welcome === isEnable) throw `welcome sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('welcome'); break

        case 'simi':
        case 'simsimi':
            requireGroupAdmin()
            if (chat.simi === isEnable) throw `simi sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('simi'); break

        case 'antilink':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiLink === isEnable) throw `antiLink sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiLink'); break

        case 'antifakeadmin':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiFakeAdmin === isEnable) throw `antiFakeAdmin sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiFakeAdmin'); break

        case 'antiflood':
            requireGroupAdmin()
            if (chat.antiFlood === isEnable) throw `antiFlood sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiFlood'); break

        case 'antimedia':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiMedia === isEnable) throw `antiMedia sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiMedia'); break

        case 'antihidetag':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiHidetag === isEnable) throw `antiHidetag sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiHidetag'); break

        case 'antikudeta':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiKudeta === isEnable) throw `antiKudeta sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiKudeta'); break

        case 'antiswgrup':
        case 'antisw':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiSwGrup === isEnable) throw `antiSwGrup sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiSwGrup'); break

        case 'antitagsw':
            requireGroupAdmin()
            if (chat.antiTagSW === isEnable) throw `antiTagSW sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiTagSW'); break

        case 'antiphishing':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiPhishing === isEnable) throw `antiPhishing sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiPhishing'); break

        case 'antiviruslink':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiVirusLink === isEnable) throw `antiVirusLink sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiVirusLink'); break

        case 'antivirus':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiVirus === isEnable) throw `antiVirus sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiVirus'); break

        case 'antiforceclose':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiForceClose === isEnable) throw `antiForceClose sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiForceClose'); break

        case 'antimetaai':
            requireGroupAdmin()
            if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
            if (chat.antiMetaAI === isEnable) throw `antiMetaAI sudah ${isEnable ? 'aktif' : 'mati'}`
            setFlag('antiMetaAI'); break

        case 'public':
            if (!isROwner) { global.dfail('rowner', m, conn); throw false }
            if (bot.self === !isEnable) throw `public sudah ${isEnable ? 'aktif' : 'mati'}`
            bot.self = !isEnable
            break

        default:
            return m.reply(`
*List option:*
welcome, simi, antilink, antifakeadmin, antiflood, antimedia,
antihidetag, antikudeta, antiswgrup, antitagsw, antiphishing,
antiviruslink, antivirus, antiforceclose, antimetaai, public

Contoh: ${usedPrefix}enable simi
`.trim())
    }

    m.reply(`*${type}* berhasil di *${isEnable ? 'nyalakan' : 'matikan'}*`)
}

handler.help = ['en', 'dis'].map(v => v + 'able *option*')
handler.tags = ['group', 'owner']
handler.command = /^((en|dis)able|(tru|fals)e|(turn)?o(n|ff)|[01])$/i

module.exports = handler
