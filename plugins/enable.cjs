var handler = async (m, {
    conn,
    usedPrefix,
    command,
    args,
    isOwner,
    isROwner
}) => {
    var isEnable = /true|enable|(turn)?on|1/i.test(command)
    var type = (args[0] || '').toLowerCase()

    // ── Inisialisasi database ──
    if (!db.data.chats) db.data.chats = {}
    if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
    var chat = db.data.chats[m.chat]

    var botJid = conn.user?.jid || conn.user?.id || ''
    if (!db.data.settings) db.data.settings = {}
    if (botJid && !db.data.settings[botJid]) db.data.settings[botJid] = {}
    var bot = botJid ? db.data.settings[botJid] : {}

    // ── Normalisasi JID ──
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

            if (botJid) {
                var botNorm = norm(botJid)
                var botP = meta.participants.find(p => {
                    if (!p) return false
                    return norm(p.id) === botNorm ||
                           norm(p.lid) === botNorm ||
                           norm(p.phoneNumber) === botNorm
                })
                liveIsBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
            }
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

    // Toggle biasa: admin grup bisa enable/disable bebas
    var toggle = (key, label = key) => {
        requireGroupAdmin()
        if (chat[key] === isEnable) throw `${label} sudah ${isEnable ? 'aktif' : 'mati'}`
        setFlag(key)
    }

    // ✅ Toggle keamanan: admin grup bisa ENABLE, tapi hanya owner yang bisa DISABLE
    var toggleSecurity = (key, label = key) => {
        requireGroupAdmin()
        if (!isEnable && !isOwner) {
            throw 'Hanya owner yang bisa mematikan fitur ini'
        }
        if (chat[key] === isEnable) throw `${label} sudah ${isEnable ? 'aktif' : 'mati'}`
        setFlag(key)
    }

    // Toggle global bot (khusus rownowner)
    var toggleGlobal = (key, label = key) => {
        if (!isROwner) { global.dfail('rowner', m, conn); throw false }
        var current = key === 'public' ? !bot.self : bot[key]
        if (current === isEnable) throw `${label} sudah ${isEnable ? 'aktif' : 'mati'}`
        if (key === 'public') bot.self = !isEnable
        else bot[key] = isEnable
    }

    // ── Switch fitur ──
    switch (type) {

        // ══════════ GRUP UMUM ══════════
        case 'welcome':
            toggle('welcome'); break

        case 'welcomeintro':
        case 'welcome-intro':
            toggle('welcomeIntro', 'welcomeIntro'); break

        case 'simi':
        case 'simsimi':
            toggle('simi'); break

        case 'autosticker':
        case 'autostick':
        case 'autostik':
            toggle('stiker'); break

        case 'game':
            toggle('game'); break

        case 'aiauto':
            toggle('aiAuto', 'aiauto'); break

        case 'autoclose':
            toggle('autoClose', 'autoclose'); break

        case 'delete':
            toggle('delete'); break

        case 'detect':
            toggle('detect'); break

        case 'viewonce':
            toggle('viewonce'); break

        case 'reminder':
            toggle('reminder'); break

        // ══════════ KEAMANAN GRUP ══════════
        case 'guardian':
            toggle('guardian'); break

        case 'antilink':
            toggleSecurity('antiLink'); break

        case 'antifakeadmin':
            toggleSecurity('antiFakeAdmin'); break

        case 'antiflood':
            toggle('antiFlood'); break

        case 'antimedia':
            toggleSecurity('antiMedia'); break

        case 'antihidetag':
            toggleSecurity('antiHidetag'); break

        case 'antikudeta':
            toggleSecurity('antiKudeta'); break

        case 'antiswgrup':
        case 'antisw':
        case 'antiswgroup':
            toggleSecurity('antiSwGrup'); break

        case 'antitagsw':
            toggle('antiTagSW'); break

        case 'antiphishing':
            toggleSecurity('antiPhishing'); break

        case 'antiviruslink':
            toggleSecurity('antiVirusLink'); break

        case 'antivirus':
            toggleSecurity('antiVirus'); break

        case 'antiforceclose':
            toggleSecurity('antiForceClose'); break

        case 'antimetaai':
            toggleSecurity('antiMetaAI'); break

        case 'antispamcall':
            toggleSecurity('antiSpamCall'); break

        case 'antispam':
            toggleSecurity('antiSpam'); break

        case 'antitoxic':
            toggle('antiToxic'); break

        case 'nofirtex':
            toggle('nofirtex'); break

        // ══════════ BOT GLOBAL (OWNER) ══════════
        case 'public':
            toggleGlobal('public'); break

        case 'pconly':
            toggleGlobal('pconly'); break

        case 'restrict':
            toggleGlobal('restrict'); break

        case 'autoread':
            toggleGlobal('autoread'); break

        // ══════════ DEFAULT ══════════
        default:
            return m.reply(`
╭─〔 *LIST OPTION* 〕─⬣
│
├─ *Grup Umum:*
│  ◦ welcome
│  ◦ welcomeintro
│  ◦ simi
│  ◦ game
│  ◦ aiauto
│  ◦ autoclose
│  ◦ autosticker
│  ◦ delete
│  ◦ detect
│  ◦ viewonce
│  ◦ reminder
│
├─ *Keamanan Grup:*
│  ◦ guardian
│  ◦ antilink
│  ◦ antifakeadmin
│  ◦ antiflood
│  ◦ antimedia
│  ◦ antihidetag
│  ◦ antikudeta
│  ◦ antiswgrup
│  ◦ antitagsw
│  ◦ antiphishing
│  ◦ antiviruslink
│  ◦ antivirus
│  ◦ antiforceclose
│  ◦ antimetaai
│  ◦ antispamcall
│  ◦ antispam
│  ◦ antitoxic
│  ◦ nofirtex
│
├─ *Bot Global (Owner):*
│  ◦ public
│  ◦ pconly
│  ◦ restrict
│  ◦ autoread
│
╰────────────⬣

*Contoh:*
▸ ${usedPrefix}enable welcomeintro
▸ ${usedPrefix}disable antilink
`.trim())
    }

    // ── Konfirmasi ──
    m.reply(`✅ *${type}* berhasil di *${isEnable ? 'nyalakan' : 'matikan'}*`)
}

handler.help = ['en', 'dis'].map(v => v + 'able *option*')
handler.tags = ['group', 'owner']
handler.command = /^((en|dis)able|(tru|fals)e|(turn)?o(n|ff)|[01])$/i

module.exports = handler
