// create by https://github.com/botstylee/botstylee
// Fondasi sistem Guild War
// Menyimpan data guild di db.data.guilds[groupId]

var handler = m => m

// ====== HELPER ======

function getGuild(db, groupId) {
    if (!db.data.guilds) db.data.guilds = {}
    if (!db.data.guilds[groupId]) {
        db.data.guilds[groupId] = {
            id: groupId,
            name: '',
            leader: null,
            officers: [],
            members: [],
            level: 1,
            exp: 0,
            resources: { gold: 0, wood: 0, stone: 0, iron: 0, food: 0 },
            troops: { infantry: 0, archer: 0, cavalry: 0 },
            points: 0,
            warsWon: 0,
            warsLost: 0,
            createdAt: Date.now(),
            lastGather: {},
            warChallenge: null
        }
    }
    return db.data.guilds[groupId]
}

function getMember(db, guild, userId) {
    return guild.members.find(m => m.id === userId)
}

function addMember(db, guild, userId, name) {
    if (!getMember(db, guild, userId)) {
        guild.members.push({
            id: userId,
            name: name || 'Unknown',
            role: 'member',
            joinedAt: Date.now(),
            contributed: { gold: 0, wood: 0, stone: 0, iron: 0, food: 0 }
        })
    }
}

function isLeader(guild, userId) {
    return guild.leader === userId
}

function isOfficer(guild, userId) {
    return guild.officers.includes(userId)
}

function canManage(guild, userId) {
    return isLeader(guild, userId) || isOfficer(guild, userId)
}

function getGuildLevelExp(level) {
    return level * 1000
}

function formatResources(r) {
    return `💰 ${r.gold} | 🪵 ${r.wood} | 🪨 ${r.stone} | ⛓️ ${r.iron} | 🍖 ${r.food}`
}

// ====== COMMAND .guild ======

handler.command = /^guild$/i
handler.tags = ['guild']
handler.help = ['guild']
handler.group = true

handler.call = async function (m, { conn }) {
    var db = global.db
    var guild = getGuild(db, m.chat)

    if (!guild.name) {
        var groupMeta = await conn.groupMetadata(m.chat)
        guild.name = groupMeta.subject || 'Guild Tanpa Nama'
        guild.leader = guild.leader || m.sender
        addMember(db, guild, m.sender, m.pushName || 'Leader')
    }

    addMember(db, guild, m.sender, m.pushName || 'Member')

    var leaderName = guild.leader ? (guild.members.find(x => x.id === guild.leader)?.name || guild.leader.split('@')[0]) : '-'
    var officerNames = guild.officers.map(o => guild.members.find(x => x.id === o)?.name || o.split('@')[0]).join(', ') || '-'

    var text = `🏰 *${guild.name}*\n\n` +
        `👑 Leader: ${leaderName}\n` +
        `⭐ Officer: ${officerNames}\n` +
        `👥 Anggota: ${guild.members.length}\n` +
        `📊 Level: ${guild.level} (${guild.exp}/${getGuildLevelExp(guild.level)} XP)\n` +
        `🏆 Poin War: ${guild.points}\n` +
        `⚔️ Menang: ${guild.warsWon} | Kalah: ${guild.warsLost}\n\n` +
        `📦 *Resource:*\n${formatResources(guild.resources)}\n\n` +
        `🛡️ *Pasukan:*\n` +
        `⚔️ Infantry: ${guild.troops.infantry}\n` +
        `🏹 Archer: ${guild.troops.archer}\n` +
        `🐎 Cavalry: ${guild.troops.cavalry}\n\n` +
        `_Command:_\n` +
        `• .gather — kumpulkan resource (6 jam cooldown)\n` +
        `• .build markas — upgrade markas\n` +
        `• .build barrack — upgrade barrack\n` +
        `• .train infantry/archer/cavalry — latih pasukan\n` +
        `• .donate <resource> <jumlah> — donasi ke guild\n` +
        `• .war <nomor grup> — tantang guild lain\n` +
        `• .guildtop — top 10 guild`

    await conn.reply(m.chat, text, m)
}

module.exports = handler

// export helper untuk dipakai plugin lain
module.exports.getGuild = getGuild
module.exports.getMember = getMember
module.exports.addMember = addMember
module.exports.isLeader = isLeader
module.exports.isOfficer = isOfficer
module.exports.canManage = canManage
module.exports.getGuildLevelExp = getGuildLevelExp
module.exports.formatResources = formatResources
