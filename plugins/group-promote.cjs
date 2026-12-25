var handler = async (m, { conn, participants = [] }) => {
    function getNumber(jid) {
        if (!jid) return ''
        return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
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
    function isAdmin(p) {
        return p?.admin === 'admin' || p?.admin === 'superadmin'
    }

    var meta = await conn.groupMetadata(m.chat).catch(() => null)
    if (!meta) return m.reply('❌ Gagal mengambil metadata grup.')

    // ✅ PERBAIKAN: cek bot admin pakai SEMUA id bot
    var botIds = [conn.user?.jid, conn.user?.id, conn.user?.lid].filter(Boolean)
    var botParticipant = botIds.map(id => findParticipant(meta, id)).find(Boolean)
    if (!isAdmin(botParticipant)) return m.reply('*Bot bukan admin!*')

    var botNum = getNumber(botIds[0] || '')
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
            // ✅ PERBAIKAN: pakai participant.id (LID atau PN) yang benar
            var targetJid = participant.id || participant.phoneNumber || participant.lid
            await conn.groupParticipantsUpdate(m.chat, [targetJid], 'promote')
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
