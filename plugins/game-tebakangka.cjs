function generateRandomNumber(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min
}

var timeout = 60000
var handler = async (m, { conn, text }) => {
    if (m.isGroup && !db.data.chats[m.chat]?.game) {
        return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan dengan *.enable game*`)
    }

    conn.tebakangka = conn.tebakangka ? conn.tebakangka : {}
    var id = m.sender

    if (id in conn.tebakangka) {
        return conn.reply(m.chat, 'Selesaikan permainanmu dulu sebelum memulai permainan baru', conn.tebakangka[id].msg)
    }

    var an = [
        { level: 'normal', min: 1, max: 10, reward: 400 },
        { level: 'hard', min: 1, max: 20, reward: 1500 },
        { level: 'extreme', min: 1, max: 30, reward: 3000 },
        { level: 'crazy', min: 1, max: 50, reward: 5000 }
    ]

    var pilihan = an.find(v => v.level.toLowerCase() === (text || '').toLowerCase()) || an[0]

    var json = {
        target: generateRandomNumber(pilihan.min, pilihan.max),
        attempt: 4,
        min: pilihan.min,
        max: pilihan.max,
        level: pilihan.level,
        reward: pilihan.reward
    }

    var anu = `*[ t e b a k - a n g k a ]*

🎋 Silahkan tebak angka yang sedang dipikirkan Bot.

*[ clue ]* => ${json.min} - ${json.max}
*[ timeout ]* => ${(timeout / 1000).toFixed(0)} detik
*[ level ]* => ${json.level}
*[ hadiah ]* => ${json.reward} MP
*[ kesempatan ]* => ${json.attempt} kali`

    var msg = await conn.reply(m.chat, anu, m)

    conn.tebakangka[id] = {
        msg,
        json,
        poin: json.reward,
        tot: setTimeout(() => {
            if (conn.tebakangka[id]) {
                conn.reply(m.chat, `*[ t i m e o u t ]*\n\n🎋 *kamu kalah*\n\n*[ angka bot ]* => ${json.target}\nAyo coba lagi 🧢`, conn.tebakangka[id].msg)
                delete conn.tebakangka[id]
            }
        }, timeout)
    }
}

// Handler jawaban dipisah ke file _ans
handler.help = ['tebakangka']
handler.command = ['tebakangka']
handler.tags = ['game']
handler.group = true

module.exports = handler
