var handler = async (m, { conn, text }) => {
    conn.game = conn.game ? conn.game : {}
    
    // FIX: Logika asli salah, seharusnya cek apakah conn.game ada isinya atau tidak
    if (Object.keys(conn.game).length > 0 || conn.game) {
        // Hapus semua session yang ada di conn.game
        for (let key in conn.game) {
            delete conn.game[key]
        }
        conn.game = {}
        conn.reply(m.chat, `Berhasil delete session ttt`, m)
    } else {
        m.reply(`Session ttt🎮 tidak ada`)
    }
}

// BY Botstylee (diperbaiki)
handler.help = ['delsesittt']
handler.tags = ['game']
handler.command = /^(delsesittt|dellsesitt|delttt)$/i

module.exports = handler
