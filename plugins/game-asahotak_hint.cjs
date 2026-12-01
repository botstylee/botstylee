let handler = async (m, { conn }) => {
    conn.asahotak = conn.asahotak ? conn.asahotak : {}
    let id = m.chat
    if (!(id in conn.asahotak)) throw false
    
    let json = conn.asahotak[id][1]
    let ans = json.jawaban
    
    // FIX: Ganti semua huruf vokal & konsonan jadi '_' (kecuali spasi)
    let clue = ans.replace(/[a-z]/gi, '_')
    m.reply('```' + clue + '```')
}
handler.command = /^ao$/i
handler.limit = true
module.exports = handler
