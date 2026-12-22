// Promote member jadi admin
var handler = async (m, { conn, participants = [] }) => {
    function getNumber(jid) {
        if (!jid) return ''
        return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
    }
    function findParticipant(meta, jid) {
        if (!jid || !meta?.participants) return null
        var num = getNumber(jid)
        return meta.participants.find(p =>
            getNumber(p.id) === num ||
            (p.lid && getNumber(p.lid) === num) ||
            (p.phoneNumber && getNumber(p.phoneNumber) === num)
        ) || null
    }
    function isAdmin(p) {
        return p?.admin === 'admin' || p?.admin === 'superadmin'
    }

    var meta = await conn.groupMetadata(m.chat).catch(() => null)
    if (!meta) return m.reply('❌ Gagal mengambil metadata grup.')

    var botJid = conn.user?.jid || conn.user?.id || ''
    var botNum = getNumber(botJid)
    var botParticipant = findParticipant(meta, botJid)
    if (!isAdmin(botParticipant)) return m.reply('*Bot bukan admin!*')

    var targets = (m.mentionedJid || []).filter(jid => getNumber(jid) !== botNum)
    if (!targets.length) return m.reply('*Format salah!* Tag member yang ingin dipromosikan.\n\nContoh: `.promote @member`')

    var results = []
    var mentions = []

    for (var target of targets) {
        var participant = findParticipant(meta, target)
        var displayJid = participant?.id || target
        mentions.push(displayJid)

        if (!participant) {
            results.push(`@${getNumber(displayJid)} bukan anggota grup ini.`)
            continue
        }

        if (isAdmin(participant)) {
            results.push(`@${getNumber(displayJid)} sudah admin.`)
            continue
        }

        try {
            await conn.groupParticipantsUpdate(m.chat, [participant.id], 'promote')
            results.push(`@${getNumber(displayJid)} berhasil dipromosikan jadi admin.`)
        } catch (error) {
            console.error('[promote]', error)
            results.push(`Gagal mempromosikan @${getNumber(displayJid)}.`)
        }
    }

    return conn.reply(m.chat, results.join('\n'), m, { mentions: [...new Set(mentions)] })
}

handler.help = ['promote @tag']
handler.tags = ['group']
handler.command = /^(promote)$/i
handler.admin = true
handler.group = true
handler.botAdmin = true

module.exports = handler
