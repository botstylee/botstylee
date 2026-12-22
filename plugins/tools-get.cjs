var handler = async (m, { conn, text }) => {
    if (!text) throw 'Masukkan URL'
    try {
        var res = await global.axios.get(text)
        if (!/text|json/.test(res.headers['content-type'])) return conn.sendFile(m.chat, text, '', text, m)
        var txt = res.data
        m.reply(typeof txt === 'string' ? txt : JSON.stringify(txt, null, 2))
    } catch (e) {
        m.reply(e.response?.data || e.message || e)
    }
}

handler.help = ['fetch', 'get'].map(v => v + ' <url>')
handler.tags = ['tools']
handler.command = /^(fetch|get)$/i
module.exports = handler
