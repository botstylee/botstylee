var handler = m => m
handler.before = async function (m, { conn, groupMetadata }) {
    if (!m.isGroup || m.fromMe) return true
    if (!db.data.chats[m.chat]?.antiSwGrup) return true

    var isSwGrup = false
    // Deteksi yang sudah ada (groupStatusMessageV2, dll)
    if (m.message?.groupStatusMessageV2 || m.message?.groupStatusMessage) isSwGrup = true
    if (m.mtype === 'groupStatusMessageV2' || m.mtype === 'groupStatusMessage') isSwGrup = true
    if (m.message?.senderKeyDistributionMessage?.groupId) isSwGrup = true
    if (m.message?.protocolMessage?.type === 5 && m.message?.protocolMessage?.key?.remoteJid === m.chat) isSwGrup = true
    if (m.mtype && /groupStatus/i.test(m.mtype)) isSwGrup = true

    // ✅ TAMBAHKAN INI: Deteksi via contextInfo
    if (m.msg?.contextInfo?.isGroupStatus === true) isSwGrup = true
    // ✅ TAMBAHKAN INI: Deteksi jika ada participantPn (indikasi LID group)
    if (m.key?.participantPn) isSwGrup = true

    if (!isSwGrup) return true

    // Cek admin
    var isBotAdmin = false
    try {
        var botJid = conn.decodeJid(conn.user.id)
        var botParticipant = groupMetadata?.participants?.find(p => conn.decodeJid(p.id) === botJid)
        isBotAdmin = botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin')
    } catch (e) {}

    if (!isBotAdmin) return true

    // Hapus
    try {
        await conn.sendMessage(m.chat, { delete: m.key })
    } catch (e) {
        console.error('[antiswgrup] Gagal hapus:', e.message)
    }

    // Warning
    var warning = `⚠️ *STORY GRUP TERDETEKSI* ⚠️\n\nHai *${m.pushName || 'Kak'}* 👋\nStory grup (SW Grup) yang kamu kirim di *${groupMetadata?.subject || 'grup ini'}* sudah *dihapus otomatis* oleh bot.\n\n🚫 *Mohon jangan mengirim SW Grup lagi*, ya.`
    try { await conn.reply(m.chat, warning, m) } catch (e) {}

    return true
}
module.exports = handler
