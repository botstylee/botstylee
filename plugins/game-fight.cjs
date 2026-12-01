let handler = async (m, { conn, usedPrefix, participants }) => {
    if (m.isGroup && !db.data.chats[m.chat].antiGame) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
    }

    conn.fight = conn.fight ? conn.fight : {}
    const delay = time => new Promise(res => setTimeout(res, time))

    if (typeof conn.fight[m.sender] != "undefined" && conn.fight[m.sender] == true) {
        return m.reply(`*Tidak bisa melakukan pertarungan lagi karena anda sedang bertarung bro.*`)
    }

    let users = participants.map(u => u.id).filter(v => v !== conn.user.jid && v !== m.sender)
    if (users.length === 0) return m.reply('Tidak ada lawan yang tersedia di grup ini.')

    var lawan = users[Math.floor(users.length * Math.random())]
    while (typeof global.db.data.users[lawan] == "undefined" || lawan == m.sender) {
        lawan = users[Math.floor(users.length * Math.random())]
    }

    let lamaPertarungan = getRandom(1, 2) // FIX: Jangan pakai 15 menit saat testing, ubah ke menit yang wajar (1-2 menit)

    m.reply(`*Kamu* (level ${global.db.data.users[m.sender].level}) menantang *${await conn.getName(lawan)}* (level ${global.db.data.users[lawan].level}) dan sedang dalam pertarungan sengit.\n\nTunggu ${lamaPertarungan} menit lagi dan lihat siapa yg menang.`)

    conn.fight[m.sender] = true

    await delay(1000 * 60 * lamaPertarungan)

    let alasanKalah = ['Noob', 'Cupu', 'Kurang hebat', 'Ampas kalahan', 'Gembel kalahan']
    let alasanMenang = ['Hebat', 'Pro', 'Master Game', 'Legenda game', 'Sangat Pro', 'Rajin Nge-push']

    let kesempatan = []
    for (let i = 0; i < global.db.data.users[m.sender].level; i++) kesempatan.push(m.sender)
    for (let i = 0; i < global.db.data.users[lawan].level; i++) kesempatan.push(lawan)

    let pointPemain = 0
    let pointLawan = 0
    for (let i = 0; i < 10; i++) {
        let unggul = getRandom(0, kesempatan.length - 1)
        if (kesempatan[unggul] == m.sender) pointPemain += 1
        else pointLawan += 1
    }

    let nameLawan = await conn.getName(lawan)
    let nameSender = await conn.getName(m.sender)

    if (pointPemain > pointLawan) {
        let hadiah = (pointPemain - pointLawan) * 10000
        global.db.data.users[m.sender].money += hadiah
        global.db.data.users[m.sender].coin = (global.db.data.users[m.sender].coin || 0) + 1
        m.reply(`*${nameSender}* [${pointPemain * 10}] - [${pointLawan * 10}] *${nameLawan}*\n\n*Kamu* (level ${global.db.data.users[m.sender].level}) MENANG melawan *${nameLawan}* (level ${global.db.data.users[lawan].level}) karena kamu ${alasanMenang[getRandom(0, alasanMenang.length - 1)]}\n\nHadiah Rp. ${hadiah.toLocaleString()}\n+1 coin`)
    } else if (pointPemain < pointLawan) {
        let denda = (pointLawan - pointPemain) * 100000
        global.db.data.users[m.sender].money -= denda
        global.db.data.users[m.sender].coin = (global.db.data.users[m.sender].coin || 0) + 1
        m.reply(`*${nameSender}* [${pointPemain * 10}] - [${pointLawan * 10}] *${nameLawan}*\n\n*Kamu* (level ${global.db.data.users[m.sender].level}) KALAH melawan *${nameLawan}* (level ${global.db.data.users[lawan].level}) karena kamu ${alasanKalah[getRandom(0, alasanKalah.length - 1)]}\n\nUang kamu berkurang Rp. ${denda.toLocaleString()}\n+1 coin`)
    } else {
        m.reply(`*${nameSender}* [${pointPemain * 10}] - [${pointLawan * 10}] *${nameLawan}*\n\nHasil imbang kak, ga dapet apa apa 😂`)
    }

    delete conn.fight[m.sender]
}

handler.help = ['fighting']
handler.tags = ['game']
handler.command = /^(fight(ing)?)$/i
handler.group = true

module.exports = handler

function getRandom(min, max) {
    min = Math.ceil(min)
    max = Math.floor(max)
    return Math.floor(Math.random() * (max - min + 1)) + min
}
