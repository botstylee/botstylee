var handler = async (m, { conn, text, usedPrefix, command }) => {
    if (!text) throw `kalo kamu nemu pesan eror, lapor pake perintah ini\n\ncontoh:\n${usedPrefix + command} selamat siang owner, sy menemukan eror seperti berikut <copy/tag pesan erornya>`
    if (text.length < 1) throw `Laporan terlalu pendek, minimal 10 karakter!`
    if (text.length > 1000) throw `Laporan terlalu panjang, maksimal 1000 karakter!`
    var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
    var teks = `*${command.toUpperCase()}*\n📮 : ${text}\n*- @${m.sender.split`@`[0]}*`
    conn.reply(ownerJid, m.quoted ? teks + m.quoted.text : teks, null, {
        mentions: [m.sender]
    })
    m.reply('☑️ Pesan Telah terkirim ke Owner!\n_*Menunggu confirmasi Dari Owner...*_')
    await delay(3000)
    conn.reply(m.chat, 'atau chat ownernya secara langsung biar nyaman ngobrolnya @' + global.nomorown, null, {
        mentions: [m.sender, ownerJid]
    })
}
handler.command = /^(order)$/i
module.exports = handler
