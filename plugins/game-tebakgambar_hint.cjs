var handler = async (m, { conn }) => {
    conn.tebakgambar = conn.tebakgambar ? conn.tebakgambar : {}
    var id = m.chat
    if (!(id in conn.tebakgambar)) throw false
    
    var json = conn.tebakgambar[id][1]
    conn.reply(m.chat, '```' + json.jawaban.replace(/[bcdfghjklmnpqrstvwxyz]/ig, '_') + '```', m)
}

handler.command = /^hint$/i
handler.limit = true
module.exports = handler
