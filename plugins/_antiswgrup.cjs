// plugins/_antiswgrup.cjs
var handler = m => m

/**
 * Deteksi apakah pesan ini adalah Group Status (SW Grup)
 * Status grup di Baileys 7.x: dikirim ke JID grup, dibungkus groupStatusMessageV2
 */
function isGroupStatus(m) {
    // Harus pesan di grup
    if (!m.chat?.endsWith('@g.us')) return false
    
    var msg = m.message || {}
    
    // Cek pembungkus groupStatusMessageV2
    var groupStatus = msg.groupStatusMessageV2
    if (!groupStatus || !groupStatus.message) return false
    
    // Cek flag isGroupStatus di contextInfo
    var inner = groupStatus.message
    var contentType = Object.keys(inner)[0]
    if (!contentType) return false
    
    var content = inner[contentType]
    if (!content?.contextInfo?.isGroupStatus) return false
    
    return true
}

/**
 * Ambil JID pengirim status grup
 * Pengirim ada di contextInfo.participant (bukan m.sender)
 */
function getStatusSender(m) {
    var msg = m.message || {}
    var groupStatus = msg.groupStatusMessageV2
    if (!groupStatus?.message) return null
    
    var inner = groupStatus.message
    var contentType = Object.keys(inner)[0]
    var content = inner[contentType]
    
    return content?.contextInfo?.participant || null
}

handler.all = async function (m) {
    if (m.isBaileys || m.fromMe) return
    if (!m.chat?.endsWith('@g.us')) return
    
    // Cek apakah ini status grup
    if (!isGroupStatus(m)) return
    
    var groupJid = m.chat
    var chat = db.data.chats[groupJid] || {}
    if (!chat.antiSwGrup) return
    
    var meta
    try {
        meta = await this.groupMetadata(groupJid)
    } catch (e) {
        return
    }
    
    // Guard: enabler harus admin
    if (chat.antiSwGrup_enabledBy) {
        var enabler = meta.participants.find(p => p.id === chat.antiSwGrup_enabledBy)
        var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
        if (!enablerIsAdmin) {
            chat.antiSwGrup = false
            delete chat.antiSwGrup_enabledBy
            return
        }
    }
    
    // Ambil pengirim status
    var actor = getStatusSender(m)
    if (!actor) {
        console.log('[antiswgrup] Tidak bisa identifikasi pengirim status grup')
        return
    }
    
    // Admin & owner kebal
    var actorP = meta.participants.find(p => p.id === actor)
    var actorIsAdmin = actorP?.admin === 'admin' || actorP?.admin === 'superadmin'
    var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
    if (actorIsAdmin || actor === ownerJid) return
    
    // Bot harus admin
    var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
    var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
    if (!isBotAdmin) {
        console.log(`[antiswgrup] Bot bukan admin di ${groupJid}, skip.`)
        return
    }
    
    // === 1. HAPUS STATUS GRUP ===
    // Status grup = pesan di grup, jadi hapus via delete biasa
    var deleted = false
    try {
        // Key untuk hapus: remoteJid = groupJid, id = m.key.id, participant = actor
        var deleteKey = {
            remoteJid: groupJid,
            fromMe: false,
            id: m.key.id,
            participant: actor
        }
        await this.sendMessage(groupJid, { delete: deleteKey })
        deleted = true
        console.log(`[antiswgrup] ✅ Hapus status grup dari ${actor}`)
    } catch (e) {
        console.error('[antiswgrup] ❌ Gagal hapus:', e.message)
    }
    
    // === 2. KICK PEMBUAT SW ===
    var kicked = false
    try {
        await this.groupParticipantsUpdate(groupJid, [actor], 'remove')
        kicked = true
        console.log(`[antiswgrup] 👢 Kick ${actor} dari ${groupJid}`)
    } catch (e) {
        console.error('[antiswgrup] ❌ Gagal kick:', e.message)
    }
    
    // === 3. NOTIFIKASI ===
    var notif = `🚨 *SW GRUP TERDETEKSI* 🚨\n\n` +
        `👤 Pembuat status: @${actor.split('@')[0]}\n` +
        `🗑️ Status: ${deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌'}\n` +
        `👢 Kick: ${kicked ? 'Berhasil ✅' : 'Gagal ❌'}\n\n` +
        `_Dilarang membuat status yang menampilkan grup ini._\n\n` +
        `_Fitur keamanan oleh Benniismael_`
    
    try {
        await this.sendMessage(groupJid, { text: notif, mentions: [actor] })
    } catch (e) {}
}

module.exports = handler
