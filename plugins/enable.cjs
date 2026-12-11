var handler = async (m, {
    conn,
    usedPrefix,
    command,
    args,
    isOwner,
    isAdmin,
    isROwner
}) => {
    var isEnable = /true|enable|(turn)?on|1/i.test(command)
    var type = (args[0] || '').toLowerCase()

    // ── Inisialisasi database ──
    if (!db.data.chats) db.data.chats = {}
    if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
    var chat = db.data.chats[m.chat]

    var botJid = conn.user.jid || conn.user.id
    if (!db.data.settings) db.data.settings = {}
    if (!db.data.settings[botJid]) db.data.settings[botJid] = {}
    var bot = db.data.settings[botJid]

    // ── Normalisasi JID (buang device part) ──
    function norm(jid) {
        if (!jid) return ''
        var s = String(jid)
        var at = s.split('@')
        if (at.length < 2) return s
        return at[0].split(':')[0] + '@' + at[1]
    }

    // ── Verifikasi admin via metadata live (LID-safe) ──
    var liveIsAdmin = false
    var liveIsBotAdmin = false
    if (m.isGroup) {
        try {
            var meta = await conn.groupMetadata(m.chat)
            var senderNorm = norm(m.sender)
            var me = meta.participants.find(p => {
                if (!p) return false
                return norm(p.id) === senderNorm ||
                       norm(p.lid) === senderNorm ||
                       norm(p.phoneNumber) === senderNorm
            })
            liveIsAdmin = me?.admin === 'admin' || me?.admin === 'superadmin'

            var botNorm = norm(botJid)
            var botP = meta.participants.find(p => {
                if (!p) return false
                return norm(p.id) === botNorm ||
                       norm(p.lid) === botNorm ||
                       norm(p.phoneNumber) === botNorm
            })
            liveIsBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
        } catch (e) {
            liveIsAdmin = false
            liveIsBotAdmin = false
        }
    }
    var canManageGroup = m.isGroup && (liveIsAdmin || isOwner)

    // ── Helper guard ──
    var requireGroupAdmin = () => {
        if (!m.isGroup) { global.dfail('group', m, conn); throw false }
        if (!canManageGroup) { global.dfail('admin', m, conn); throw false }
    }

    var setFlag = (key) => {
        chat[key] = isEnable
        if (isEnable) chat[key + '_enabledBy'] = m.sender
        else delete chat[key + '_enabledBy']
    }

    var toggle = (key, label = key, requireOwnerToDisable = true) => {
        requireGroupAdmin()
        if (!isEnable && requireOwnerToDisable && !isOwner) {
            throw 'Hanya owner yang bisa mematikan fitur ini'
        }
        if (chat[key] === isEnable) throw `${label} sudah ${isEnable ? 'aktif' : 'mati'}`
        setFlag(key)
    }

    // ── Switch fitur ──
    switch (type) {

        // ══════════ GRUP UMUM ══════════
        case 'welcome':
            toggle('welcome'); break

        case 'simi':
        case 'simsimi':
            toggle('simi'); break

        case 'autosticker':
        case 'autostick':
        case 'autostik':
            toggle('stiker'); break

        case 'game':
            toggle('game', 'game', false); break

        case 'delete':
            toggle('delete', 'delete', false); break

        case 'detect':
            toggle('detect', 'detect', false); break

        case 'viewonce':
            toggle('viewonce', 'viewonce', false); break

        case 'reminder':
            toggle('reminder', 'reminder', false); break

        // ══════════ KEAMANAN GRUP ══════════
        case 'antilink':
            toggle('antiLink'); break

        case 'antifakeadmin':
            toggle('antiFakeAdmin'); break

        case 'antiflood':
            toggle('antiFlood', 'antiFlood', false); break

        case 'antimedia':
            toggle('antiMedia'); break

        case 'antihidetag':
            toggle('antiHidetag'); break

        case 'antikudeta':
            toggle('antiKudeta'); break

        case 'antiswgrup':
        case 'antisw':
        case 'antiswgroup':
            toggle('antiSwGrup'); break

        case 'antitagsw':
            toggle('antiTagSW', 'antiTagSW', false); break

        case 'antiphishing':
            toggle('antiPhishing'); break

        case 'antiviruslink':
            toggle('antiVirusLink'); break

        case 'antivirus':
            toggle('antiVirus'); break

        case 'antiforceclose':
            toggle('antiForceClose'); break

        case 'antimetaai':
            toggle('antiMetaAI'); break

        case 'antispamcall':
            toggle('antiSpamCall'); break

        case 'antispam':
            toggle('antiSpam'); break

        case 'antitoxic':
            toggle('antiToxic', 'antiToxic', false); break

        case 'nofirtex':
            toggle('nofirtex', 'nofirtex', false); break

        // ══════════ BOT GLOBAL ══════════
        case 'public':
            if (!isROwner) { global.dfail('rowner', m, conn); throw false }
            if (bot.self === !isEnable) throw `public sudah ${isEnable ? 'aktif' : 'mati'}`
            bot.self = !isEnable
            break

        case 'pconly':
            if (!isROwner) { global.dfail('rowner', m, conn); throw false }
            if (bot.pconly === isEnable) throw `pconly sudah ${isEnable ? 'aktif' : 'mati'}`
            bot.pconly = isEnable
            break

        case 'restrict':
            if (!isROwner) { global.dfail('rowner', m, conn); throw false }
            if (bot.restrict === isEnable) throw `restrict sudah ${isEnable ? 'aktif' : 'mati'}`
            bot.restrict = isEnable
            break

        case 'autoread':
            if (!isROwner) { global.dfail('rowner', m, conn); throw false }
            if (bot.autoread === isEnable) throw `autoread sudah ${isEnable ? 'aktif' : 'mati'}`
            bot.autoread = isEnable
            break

        // ══════════ DEFAULT ══════════
        default:
            return m.reply(`
*List opsi yang tersedia:*

▸ *Grup umum:*
welcome, simi, autosticker, game, delete, detect, viewonce, reminder

▸ *Keamanan grup:*
antilink, antifakeadmin, antiflood, antimedia, antihidetag,
antikudeta, antiswgrup, antitagsw, antiphishing, antiviruslink,
antivirus, antiforceclose, antimetaai, antispamcall, antispam,
antitoxic, nofirtex

▸ *Bot global (owner):*
public, pconly, restrict, autoread

*Contoh:*
${usedPrefix}enable simi
${usedPrefix}disable antilink
`.trim())
    }

    // ── Kirim konfirmasi ──
    await m.reply(`*${type}* berhasil di *${isEnable ? 'nyalakan' : 'matikan'}*`)
}

handler.help = ['en', 'dis'].map(v => v + 'able *option*')
handler.tags = ['group', 'owner']
handler.command = /^((en|dis)able|(tru|fals)e|(turn)?o(n|ff)|[01])$/i

module.exports = handler
