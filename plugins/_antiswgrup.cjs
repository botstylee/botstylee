// create by botstylee
// SW Grup: admin/owner → hapus saja. Member → hapus + kick.

var handler = m => m

handler.before = async function (m, { conn, groupMetadata }) {
    try {
        if (!m.isGroup) return true

        var database = global.db
        if (!database || !database.data) return true
        var chat = database.data.chats?.[m.chat]
        if (!chat || !chat.antiSwGrup) return true

        var isSwGrup = detectSwGrup(m)
        if (!isSwGrup) return true

        console.log('[antiswgrup] SW Grup terdeteksi dari', m.sender, '| mtype:', m.mtype, '| fromMe:', m.fromMe)

        var meta = groupMetadata
        if (!meta || !meta.participants) {
            try {
                meta = await conn.groupMetadata(m.chat)
            } catch {
                meta = null
            }
        }

        var botJid = normalizeJid(conn.user?.id || conn.user?.jid || '')
        var botParticipant = meta?.participants?.find(p => normalizeJid(p.id) === botJid)
        var isBotAdmin = !!(botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin'))

        if (!isBotAdmin) {
            console.log('[antiswgrup] Bot bukan admin, tidak bisa hapus SW Grup.')
            return true
        }

        var senderNumber = normalizeNumber(m.sender)
        var ownerNumbers = (global.owner || []).map(([num]) => normalizeNumber(num))
        var isOwner = ownerNumbers.includes(senderNumber) || m.fromMe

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

    if (msg.groupStatusMessageV2) return true
    if (msg.groupStatusMessage) return true
    if (mtype === 'groupStatusMessageV2') return true
    if (mtype === 'groupStatusMessage') return true
    if (/groupStatus/i.test(mtype)) return true

    // viewOnce wrapper
    if (msg.viewOnceMessageV2?.message?.groupStatusMessageV2) return true
    if (msg.viewOnceMessage?.message?.groupStatusMessageV2) return true
    if (msg.viewOnceMessageV2Extension?.message?.groupStatusMessageV2) return true

    // documentWithCaption / editedMessage wrapper
    if (msg.documentWithCaptionMessage?.message?.groupStatusMessageV2) return true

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
