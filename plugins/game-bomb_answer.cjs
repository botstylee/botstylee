const util = require('util');

let handler = m => m

handler.before = async function (m) {
    try {
        let id = m.sender
        let timeout = 180000
        let reward = randomInt(100, 800)
        let users = global.db.data.users[m.sender]
        
        // FIX: Pastikan user ada di database
        if (!users) return !0 
        
        let body = (typeof m.text == 'string' ? m.text : '')
        conn.bomb = conn.bomb ? conn.bomb : {}

        let isSurrender = /^(suren)$/i.test(body)
        if (isSurrender) {
            if (!(id in conn.bomb)) return !0 // FIX: Cegah error jika tidak ada game berjalan
            await conn.reply(m.chat, `🚩 Menyerah`, m)
            clearTimeout(conn.bomb[id][2])
            delete conn.bomb[id]
            return !0
        }

        if ((id in conn.bomb) && !isNaN(body)) {
            let json = conn.bomb[id][1].find(v => v.position == body)
            if (!json) return conn.reply(m.chat, `🚩 Untuk membuka kotak kirim angka 1 - 9`, m)

            if (json.emot == '💥') {
                json.state = true
                let bomb = conn.bomb[id][1]
                let teks = `乂  *B O M B*\n\n`
                teks += bomb.slice(0, 3).map(v => v.state ? v.emot : v.number).join('') + '\n'
                teks += bomb.slice(3, 6).map(v => v.state ? v.emot : v.number).join('') + '\n'
                teks += bomb.slice(6).map(v => v.state ? v.emot : v.number).join('') + '\n\n'
                teks += `Timeout : [ *${((timeout / 1000) / 60)} menit* ]\n`
                teks += `*Permainan selesai!*, kotak berisi bom terbuka : (- *${formatNumber(reward)}*)`

                // FIX: Ubah ke pesan teks biasa
                conn.reply(m.chat, teks, m).then(() => {
                    users.exp < reward ? users.exp = 0 : users.exp -= reward
                    clearTimeout(conn.bomb[id][2])
                    delete conn.bomb[id]
                })
            } else if (json.state) {
                return conn.reply(m.chat, `🚩 Kotak ${json.number} sudah di buka silahkan pilih kotak yang lain.`, m)
            } else {
                json.state = true
                let changes = conn.bomb[id][1]
                let open = changes.filter(v => v.state && v.emot != '💥').length

                if (open >= 8) {
                    let teks = `乂  *B O M B*\n\n`
                    teks += `Kirim angka *1* - *9* untuk membuka *9* kotak nomor di bawah ini :\n\n`
                    teks += changes.slice(0, 3).map(v => v.state ? v.emot : v.number).join('') + '\n'
                    teks += changes.slice(3, 6).map(v => v.state ? v.emot : v.number).join('') + '\n'
                    teks += changes.slice(6).map(v => v.state ? v.emot : v.number).join('') + '\n\n'
                    teks += `Timeout : [ *${((timeout / 1000) / 60)} menit* ]\n`
                    teks += `*Permainan selesai!* kotak berisi bom tidak terbuka : (+ *${formatNumber(reward)}*)`

                    conn.reply(m.chat, teks, m).then(() => {
                        users.exp += reward
                        clearTimeout(conn.bomb[id][2])
                        delete conn.bomb[id]
                    })
                } else {
                    let teks = `乂  *B O M B*\n\n`
                    teks += `Kirim angka *1* - *9* untuk membuka *9* kotak nomor di bawah ini :\n\n`
                    teks += changes.slice(0, 3).map(v => v.state ? v.emot : v.number).join('') + '\n'
                    teks += changes.slice(3, 6).map(v => v.state ? v.emot : v.number).join('') + '\n'
                    teks += changes.slice(6).map(v => v.state ? v.emot : v.number).join('') + '\n\n'
                    teks += `Timeout : [ *${((timeout / 1000) / 60)} menit* ]\n`
                    teks += `Kotak berisi bom tidak terbuka : (+ *${formatNumber(reward)}*)`

                    conn.reply(m.chat, teks, m).then(() => {
                        users.exp += reward
                    })
                }
            }
        }
    } catch (e) {
        return conn.reply(m.chat, util.format(e), m)
    }
    return !0
}

handler.exp = 0

function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function formatNumber(number) {
    return number.toLocaleString();
}

module.exports = handler
