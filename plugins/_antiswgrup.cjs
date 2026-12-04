var handler = m => m

function unwrapMessage(raw) {
    var curr = raw
    var depth = 0
    while (curr && typeof curr === 'object' && depth < 5) {
        depth++
        if (curr.ephemeralMessage?.message) { curr = curr.ephemeralMessage.message; continue }
        if (curr.viewOnceMessage?.message) { curr = curr.viewOnceMessage.message; continue }
        if (curr.viewOnceMessageV2?.message) { curr = curr.viewOnceMessageV2.message; continue }
        if (curr.documentWithCaptionMessage?.message) { curr = curr.documentWithCaptionMessage.message; continue }
        break
    }
    return curr || {}
}

function isGroupStatus(m) {
    if (!m?.chat?.endsWith('@g.us')) return false
    var base = unwrapMessage(m.message || {})
    
    if (base.groupStatusMessageV2 || base.groupStatusMessage) return true
    
    var keys = Object.keys(base)
    for (var k of keys) {
        if (base[k]?.contextInfo?.isGroupStatus === true) return true
    }
    return false
}

function getSender(m) {
    var base = unwrapMessage(m.message || {})
    var ctxParticipant = ''
    var keys = Object.keys(base)
    
    for (var k of keys) {
        if (base[k]?.contextInfo?.participant) {
            ctxParticipant = base[k].contextInfo.participant
            break
        }
    }
    return m.key?.participant || ctxParticipant || m.sender
}

handler.all = async function (m) {
    if (m.isBaileys || m.fromMe) return
    if (!isGroupStatus(m)) return

    var chat = db.data.chats[m.chat] || {}
    if (!chat.antiSwGrup) return

    var meta
    try {
        meta = await this.groupMetadata(m.chat)
    } catch { return }

    var sender = getSender(m)
    if (!sender) return

    var participant = meta.participants.find(p => p.id === sender || p.lid === sender)
    var realJid = participant?.id || sender

    var isAdmin = participant?.admin === 'admin' || participant?.admin === 'superadmin'
    var ownerNum = (global.nomorown || '').replace(/\D/g, '')
    var isOwner = ownerNum && realJid.includes(ownerNum)
    
    if (isAdmin || isOwner) return

    var botId = this.user?.id || this.user?.jid || ''
    var botParticipant = meta.participants.find(p => p.id === botId || p.lid === botId)
    var isBotAdmin = botParticipant?.admin === 'admin' || botParticipant?.admin === 'superadmin'
    
    if (!isBotAdmin) return

    try {
        await this.sendMessage(m.chat, { delete: m.key })
        await this.kick(m.chat, [realJid])
        
        var notif = `🚨 *SW GRUP TERDETEKSI*\n\n` +
            `👤 Pembuat: @${realJid.split('@')[0]}\n` +
            `⚡ Tindakan: Dihapus & Ditendang\n\n` +
            `_Dilarang membuat status grup_`
            
        await this.sendMessage(m.chat, { text: notif, mentions: [realJid] })
    } catch (e) {
        console.error('[antiswgrup]', e.message)
    }
}

module.exports = handler
