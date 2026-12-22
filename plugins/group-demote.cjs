var handler = async (m, { conn, participants = [] }) => {
    function norm(jid) {
        if (!jid || typeof jid !== 'string') return ''
        var at = jid.split('@')
        if (at.length < 2) return jid
        return at[0].split(':')[0] + '@' + at[1]
    }
    function getNumber(jid) {
        if (!jid) return ''
        return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
    }
    function isAdmin(p) {
        return p?.admin === 'admin' || p?.admin === 'superadmin'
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

    var meta = await conn.groupMetadata(m.chat).catch(() => null)
    if (!meta) return m.reply('❌ Gagal mengambil metadata grup.')

    var targets = [
        ...new Set(
            (Array.isArray(m.mentionedJid) ? m.mentionedJid : [])
                .map(jid => norm(jid))
                .filter(jid => jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid'))
        )
    ]

    if (!targets.length) {
        return m.reply('*Format salah!*\n\nTag admin yang ingin diturunkan.\n\nContoh:\n*.demote @admin*')
    }

    var botJid = norm(conn.user?.jid || conn.user?.id || '')
    var botNum = getNumber(botJid)

    var botParticipant = findParticipant(meta, botJid)
    if (!isAdmin(botParticipant)) {
        return m.reply('*Bot bukan admin!* Jadikan bot admin terlebih dahulu.')
    }

    var results = []
    var mentions = []

    for (var target of targets) {
        var participant = findParticipant(meta, target)
        var displayJid = participant?.id || target
        mentions.push(displayJid)

        if (getNumber(target) === botNum) {
            results.push(`@${getNumber(displayJid)} adalah akun bot dan tidak diproses.`)
            continue
        }

        if (!participant) {
            results.push(`@${getNumber(displayJid)} bukan anggota grup ini.`)
            continue
        }

        if (!isAdmin(participant)) {
            results.push(`@${getNumber(displayJid)} bukan admin.`)
            continue
        }

        try {
            var targetJid = participant.id.endsWith('@lid')
                ? (participant.phoneNumber || participant.id)
                : participant.id
            var response = await conn.groupParticipantsUpdate(m.chat, [targetJid], 'demote')
            var item = Array.isArray(response) ? response[0] : null
            if (item?.status && !['200', 200].includes(item.status)) {
                results.push(`Penurunan admin @${getNumber(displayJid)} gagal (status ${item.status}).`)
            } else {
                results.push(`@${getNumber(displayJid)} berhasil diturunkan dari admin.`)
            }
        } catch (error) {
            console.error('[demote]', error)
            results.push(`Gagal menurunkan @${getNumber(displayJid)} dari admin.`)
        }
    }

    return conn.reply(m.chat, results.join('\n'), m, { mentions: [...new Set(mentions)] })
}

handler.help = ['demote @tag']
handler.tags = ['group']
handler.command = /^(demote)$/i
handler.admin = true
handler.group = true
handler.botAdmin = true

module.exports = handler
