// plugins/_antiswgrup.cjs
// Fitur: Hapus otomatis SW Grup + kick member (kecuali owner)

var handler = m => m

handler.before = async function (m, { conn, groupMetadata }) {
    if (!m.isGroup || m.fromMe) return true
    if (!db.data.chats[m.chat]?.antiSwGrup) return true

    // === 1. DETEKSI SW GRUP YANG BENAR ===
    // SW Grup dikirim sebagai groupStatusMessageV2 di dalam message
    var isSwGrup = false

    // Cek wrapper groupStatusMessageV2 (paling akurat)
    if (m.message?.groupStatusMessageV2) isSwGrup = true
    // Cek wrapper groupStatusMessage (versi lama)
    if (m.message?.groupStatusMessage) isSwGrup = true
    // Cek tipe pesan langsung
    if (m.mtype === 'groupStatusMessageV2' || m.mtype === 'groupStatusMessage') isSwGrup = true
    // Cek regex nama tipe
    if (m.mtype && /groupStatus/i.test(m.mtype)) isSwGrup = true

    // ✅ HAPUS baris senderKeyDistributionMessage — itu false positive!
    // senderKeyDistributionMessage SELALU ada di pesan grup, bukan penanda SW Grup

    if (!isSwGrup) return true

    // === 2. CEK BOT ADMIN ===
    var isBotAdmin = false
    try {
        var botJid = conn.user.id.split(':')[0] + '@s.whatsapp.net'
        var botParticipant = groupMetadata?.participants?.find(p => p.id === botJid)
        isBotAdmin = botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin')
    } catch (e) {
        console.error('[antiswgrup] Gagal cek admin:', e.message)
    }

    if (!isBotAdmin) {
        console.log('[antiswgrup] Bot bukan admin, tidak bisa hapus SW Grup.')
        return true
    }

    // === 3. CEK APAKAH PENGIRIM ADALAH OWNER ===
    var senderNumber = (m.sender || '').replace(/[^0-9]/g, '')
    var ownerNumbers = (global.owner || []).map(([num]) => String(num).replace(/[^0-9]/g, ''))
    var isOwner = ownerNumbers.includes(senderNumber) || m.fromMe

    // === 4. HAPUS SW GRUP ===
    try {
        await conn.sendMessage(m.chat, { delete: m.key })
        console.log(`[antiswgrup] SW Grup dari ${m.sender} dihapus.`)
    } catch (e) {
        console.error('[antiswgrup] Gagal hapus:', e.message)
    }

    // === 5. KICK JIKA BUKAN OWNER ===
    if (!isOwner) {
        try {
            await conn.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
            console.log(`[antiswgrup] Member ${m.sender} di-kick karena kirim SW Grup.`)
        } catch (e) {
            console.error('[antiswgrup] Gagal kick:', e.message)
        }
    } else {
        console.log(`[antiswgrup] Owner ${m.sender} kirim SW Grup — hanya dihapus, tidak di-kick.`)
    }

    // === 6. PERINGATAN (opsional) ===
    var senderName = m.pushName || m.name || 'Kak'
    var groupName = groupMetadata?.subject || 'grup ini'
    var warning

    if (isOwner) {
        warning = `⚠️ *SW Grup dihapus*\n\nHai Owner, story grup yang kamu kirim di *${groupName}* sudah dihapus otomatis. Kamu tidak di-kick.`
    } else {
        warning = `⚠️ *SW Grup Terdeteksi*\n\nHai *${senderName}*, story grup yang kamu kirim di *${groupName}* sudah dihapus dan kamu dikeluarkan dari grup.\n\n🚫 Mohon jangan kirim SW Grup lagi.`
    }

    try {
        await conn.reply(m.chat, warning, m)
    } catch (e) {
        console.error('[antiswgrup] Gagal kirim peringatan:', e.message)
    }

    return true
}

module.exports = handler
