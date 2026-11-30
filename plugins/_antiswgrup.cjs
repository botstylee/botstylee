// plugins/_antiswgrup.cjs
// SW Grup: admin/owner → hapus saja. Member → hapus + kick.

var handler = m => m

handler.before = async function (m, { conn, groupMetadata }) {
    try {
        if (!m.isGroup) return true

        var database = global.db
        if (!database || !database.data) return true
        var chat = database.data.chats?.[m.chat]
        if (!chat || !chat.antiSwGrup) return true

        // Panggil fungsi deteksi
        var isSwGrup = detectSwGrup(m)

        if (!isSwGrup) return true

        console.log('[antiswgrup] SW Grup terdeteksi dari', m.sender, '| mtype:', m.mtype)

        var meta = groupMetadata
        if (!meta || !meta.participants) {
            try { meta = await conn.groupMetadata(m.chat) } catch { meta = null }
        }

        // ✅ Perbaikan: gunakan participantAlt untuk mencocokkan bot di metadata
        var botId = conn.user?.id || conn.user?.jid || ''
        var botParticipant = meta?.participants?.find(p => {
            // Cocokkan langsung jika id sama
            if (p.id === botId) return true
            // Jika id adalah LID dan participantAlt adalah PN (atau sebaliknya)
            if (p.participantAlt && p.participantAlt === botId) return true
            // Fallback: cocokkan bagian numerik saja (kurang ideal, tapi berguna sebagai cadangan)
            var botNum = String(botId).split('@')[0].split(':')[0]
            var pNum = String(p.id).split('@')[0].split(':')[0]
            return botNum === pNum
        })
        var isBotAdmin = !!(botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin'))

        if (!isBotAdmin) {
            console.log('[antiswgrup] Bot bukan admin, tidak bisa hapus SW Grup.')
            return true
        }

        // ✅ Perbaikan: cek owner menggunakan LID mapping yang lebih andal
        var senderLid = m.sender
        if (m.sender && m.sender.endsWith('@s.whatsapp.net')) {
            try {
                senderLid = await conn.signalRepository.lidMapping.getLIDForPN(m.sender) || m.sender
            } catch { senderLid = m.sender }
        }

        var ownerLids = await Promise.all((global.owner || []).map(async ([num]) => {
            var pn = String(num).replace(/[^0-9]/g, '') + '@s.whatsapp.net'
            try {
                return await conn.signalRepository.lidMapping.getLIDForPN(pn) || pn
            } catch { return pn }
        }))

        var isOwner = ownerLids.includes(senderLid) || m.fromMe

        // Hapus dulu
        try {
            await conn.sendMessage(m.chat, { delete: m.key })
            console.log('[antiswgrup] SW Grup dihapus:', m.key?.id)
        } catch (e) {
            console.error('[antiswgrup] Gagal hapus:', e.message)
        }

        // Kick kalau bukan owner
        if (!isOwner) {
            try {
                await conn.groupParticipantsUpdate(m.chat, [m.sender], 'remove')
                console.log('[antiswgrup] Member di-kick:', m.sender)
            } catch (e) {
                console.error('[antiswgrup] Gagal kick:', e.message)
            }
        } else {
            console.log('[antiswgrup] Owner kirim SW Grup — hanya dihapus, tidak di-kick.')
        }

        return true
    } catch (e) {
        console.error('[antiswgrup] Error:', e.message)
        return true
    }
}

function detectSwGrup(m) {
    if (!m || !m.message) return false

    var msg = m.message
    var mtype = m.mtype || ''

    // 1. Deteksi SW Grup V2 / V1
    if (msg.groupStatusMessageV2) return true
    if (msg.groupStatusMessage) return true
    if (mtype === 'groupStatusMessageV2') return true
    if (mtype === 'groupStatusMessage') return true
    if (/groupStatus/i.test(mtype)) return true

    // 2. Deteksi ViewOnce wrapper (SW Grup sering dibungkus ViewOnce)
    if (msg.viewOnceMessageV2?.message?.groupStatusMessageV2) return true
    if (msg.viewOnceMessage?.message?.groupStatusMessageV2) return true
    if (msg.viewOnceMessageV2Extension?.message?.groupStatusMessageV2) return true
    if (msg.viewOnceMessageV2?.message?.groupStatusMessage) return true
    if (msg.viewOnceMessage?.message?.groupStatusMessage) return true

    // 3. Deteksi Group Status Mention (Teks yang ngetag status grup)
    if (msg.extendedTextMessage?.contextInfo?.statusMentions?.length > 0) return true

    // ❌ HAPUS blok protocolMessage — itu untuk Revoke, bukan SW Grup.
    // if (msg.protocolMessage) { ... }  // JANGAN GUNAKAN INI

    return false
}

function normalizeJid(jid) {
    if (!jid || typeof jid !== 'string') return ''
    return jid.split(':')[0].split('@')[0]
}

function normalizeNumber(num) {
    if (!num) return ''
    return String(num).replace(/[^0-9]/g, '')
}

module.exports = handler
