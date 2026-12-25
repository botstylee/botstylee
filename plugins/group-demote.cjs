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
    // ✅ PERBAIKAN: cek semua field + cocokkan nomor
    function findParticipant(meta, jid) {
        if (!jid || !meta?.participants) return null
        var num = getNumber(jid)
        if (!num) return null
        return meta.participants.find(p => {
            if (!p) return false
            if (getNumber(p.id) === num) return true
            if (p.lid && getNumber(p.lid) === num) return true
            if (p.phoneNumber && getNumber(p.phoneNumber) === num) return true
            if (p.jid && getNumber(p.jid) === num) return true
            return false
        }) || null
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

    // ✅ PERBAIKAN: cek bot admin pakai SEMUA id bot
    var botIds = [conn.user?.jid, conn.user?.id, conn.user?.lid].filter(Boolean)
    var botParticipant = botIds.map(id => findParticipant(meta, id)).find(Boolean)
    if (!isAdmin(botParticipant)) {
        return m.reply('*Bot bukan admin!* Jadikan bot admin terlebih dahulu.')
    }

    var botNum = getNumber(botIds[0] || '')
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
            // ✅ PERBAIKAN: pakai participant.id (LID atau PN) yang benar
            var targetJid = participant.id || participant.phoneNumber || participant.lid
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
