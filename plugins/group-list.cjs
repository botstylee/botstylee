// Daftar grup yang bot ikuti
var handler = async (m, { conn, isOwner }) => {
    var groups = Object.values(await conn.groupFetchAllParticipating().catch(() => ({})))
    var txt = `*GROUPS LIST*\n\n*Total:* ${groups.length}\n\n`
    var botJid = conn.user?.jid || conn.user?.id || ''
    var botNum = botJid.split('@')[0].split(':')[0]

    for (var i = 0; i < groups.length; i++) {
        var chat = db.data.chats[groups[i].id] || {}
        var { grouprental, expired } = chat
        var botParticipant = groups[i].participants.find(v => {
            var vNum = (v.id || '').split('@')[0].split(':')[0]
            return vNum === botNum
        })
        var isBotAdmin = botParticipant ? !!botParticipant.admin : false
        var expiredText = grouprental && expired ? '*• Expired:* ' + msToDate(expired - new Date() * 1) + '\n' : ''

        txt += `*• Subject:* ${groups[i].subject}\n` +
            `*• ID:* ${groups[i].id}\n` +
            `${isOwner ? `*• Participants:* ${groups[i].participants.length}\n` : ''}` +
            `${isOwner ? `*• isBotAdmin:* ${isBotAdmin}\n` : ''}` +
            `${expiredText}\n`
    }
    m.reply(txt.trim())
}

handler.command = /^list(gc|gro?up)$/i
handler.help = ['listgroup']
handler.tags = ['info']

module.exports = handler

function msToDate(ms) {
    var days = Math.floor(ms / (24 * 60 * 60 * 1000))
    var daysms = ms % (24 * 60 * 60 * 1000)
    var hours = Math.floor(daysms / (60 * 60 * 1000))
    var hoursms = ms % (60 * 60 * 1000)
    var minutes = Math.floor(hoursms / (60 * 1000))
    return days + " Hari " + hours + " Jam " + minutes + " Menit"
}
