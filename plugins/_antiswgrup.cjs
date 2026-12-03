var handler = m => m

/**
 * Ekstrak nomor digit saja dari JID atau LID (misal: 628xxx@s.whatsapp.net -> 628xxx)
 */
function extractDigits(jid) {
    if (!jid || typeof jid !== 'string') return ''
    return jid.split('@')[0].split(':')[0].replace(/\D/g, '')
}

/**
 * Cari peserta di groupMetadata dengan dukungan pencocokan JID / LID / nomor
 */
function findParticipant(participants, targetJid, altJid = '') {
    if (!Array.isArray(participants)) return null
    var candidates = [targetJid, altJid].filter(Boolean)
    var candidateDigits = new Set(candidates.map(extractDigits).filter(Boolean))

    for (var i = 0; i < participants.length; i++) {
        var p = participants[i]
        if (!p) continue
        if (candidates.includes(p.id) || (p.lid && candidates.includes(p.lid)) || (p.jid && candidates.includes(p.jid))) {
            return p
        }
        var pDigits = extractDigits(p.id) || extractDigits(p.lid) || extractDigits(p.jid)
        if (pDigits && candidateDigits.has(pDigits)) {
            return p
        }
    }
    return null
}

/**
 * Unwrap pesan berlapis (seperti viewOnceMessage / ephemeralMessage)
 */
function unwrapMessageContent(rawMsg) {
    var curr = rawMsg
    var guard = 0
    while (curr && typeof curr === 'object' && guard < 6) {
        guard++
        if (curr.ephemeralMessage?.message) {
            curr = curr.ephemeralMessage.message
            continue
        }
        if (curr.viewOnceMessage?.message) {
            curr = curr.viewOnceMessage.message
            continue
        }
        if (curr.viewOnceMessageV2?.message) {
            curr = curr.viewOnceMessageV2.message
            continue
        }
        if (curr.viewOnceMessageV2Extension?.message) {
            curr = curr.viewOnceMessageV2Extension.message
            continue
        }
        if (curr.documentWithCaptionMessage?.message) {
            curr = curr.documentWithCaptionMessage.message
            continue
        }
        break
    }
    return curr || {}
}

/**
 * Ambil objek wrapper status grup jika ada (groupStatusMessageV2 / groupStatusMessage)
 */
function getGroupStatusWrapper(m) {
    var base = unwrapMessageContent(m?.message || {})
    if (base.groupStatusMessageV2 && typeof base.groupStatusMessageV2 === 'object') {
        return { wrapper: base.groupStatusMessageV2, version: 'v2' }
    }
    if (base.groupStatusMessage && typeof base.groupStatusMessage === 'object') {
        return { wrapper: base.groupStatusMessage, version: 'v1' }
    }
    return null
}

/**
 * Deteksi apakah pesan ini adalah Group Status (SW Grup)
 */
function isGroupStatus(m) {
    if (!m || !m.chat?.endsWith('@g.us')) return false

    var statusInfo = getGroupStatusWrapper(m)
    if (statusInfo) {
        var inner = unwrapMessageContent(statusInfo.wrapper.message || statusInfo.wrapper)
        var keys = Object.keys(inner || {})
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i]
            if (k === 'senderKeyDistributionMessage' || k === 'messageContextInfo') continue
            var payload = inner[k]
            if (payload && typeof payload === 'object') {
                // Jika ada flag isGroupStatus eksplisit true, langsung valid
                if (payload.contextInfo?.isGroupStatus === true) return true
                // Jika sudah berada di dalam groupStatusMessageV2 / groupStatusMessage di chat @g.us, tetap anggap SW Grup
                return true
            }
        }
        return true
    }

    // Fallback cek flag isGroupStatus pada konten langsung di chat grup
    var directInner = unwrapMessageContent(m.message || {})
    var directKeys = Object.keys(directInner || {})
    for (var j = 0; j < directKeys.length; j++) {
        var dk = directKeys[j]
        var dPayload = directInner[dk]
        if (dPayload && typeof dPayload === 'object' && dPayload.contextInfo?.isGroupStatus === true) {
            return true
        }
    }

    return false
}

/**
 * Ambil informasi pengirim status grup (jid, lid, participantKey)
 */
function getStatusSenderInfo(m) {
    var statusInfo = getGroupStatusWrapper(m)
    var inner = statusInfo ? unwrapMessageContent(statusInfo.wrapper.message || statusInfo.wrapper) : unwrapMessageContent(m?.message || {})

    var ctxParticipant = ''
    var keys = Object.keys(inner || {})
    for (var i = 0; i < keys.length; i++) {
        var k = keys[i]
        if (k === 'senderKeyDistributionMessage' || k === 'messageContextInfo') continue
        var p = inner[k]
        if (p?.contextInfo?.participant) {
            ctxParticipant = p.contextInfo.participant
            break
        }
    }

    var keyParticipant = m?.key?.participant || ''
    var keyParticipantPn = m?.key?.participantPn || ''
    var mSender = m?.sender || ''

    // Prioritaskan participant dari key/contextInfo/m.sender
    var primary = keyParticipant || ctxParticipant || mSender || keyParticipantPn || null
    var secondary = keyParticipantPn || ctxParticipant || mSender || keyParticipant || null
    if (secondary === primary) secondary = null

    return {
        primary,
        secondary
    }
}

/**
 * Hapus SW Grup menggunakan revoke dengan meta is_group_status + fallback delete biasa
 */
async function deleteGroupStatusMessage(sock, groupJid, m, actor) {
    var msgId = m?.key?.id
    if (!msgId) return false

    var targetParticipant = m?.key?.participant || actor || undefined
    var revokeKey = {
        remoteJid: groupJid,
        fromMe: Boolean(m?.key?.fromMe),
        id: msgId
    }
    if (targetParticipant) {
        revokeKey.participant = targetParticipant
    }

    // 1. Coba revoke khusus group status (Baileys / WhatsApp protocolMessage REVOKE)
    try {
        var baileysMod = null
        try {
            baileysMod = require('@whiskeysockets/baileys')
        } catch (_) {
            try {
                baileysMod = require('baileys')
            } catch (_) {}
        }

        if (baileysMod && typeof baileysMod.generateWAMessageFromContent === 'function' && typeof sock.relayMessage === 'function') {
            var protoObj = baileysMod.proto || {}
            var revokeType = protoObj?.Message?.ProtocolMessage?.Type?.REVOKE ?? 0
            var botJid = sock.user?.jid || sock.user?.id || ''

            var revokeContent = {
                protocolMessage: {
                    key: revokeKey,
                    type: revokeType
                }
            }

            var builtMsg = baileysMod.generateWAMessageFromContent(groupJid, revokeContent, {
                userJid: botJid
            })

            await sock.relayMessage(groupJid, builtMsg.message, {
                messageId: builtMsg.key?.id || ('REV_' + Date.now()),
                additionalAttributes: {
                    edit: '8'
                },
                additionalNodes: [
                    {
                        tag: 'meta',
                        attrs: {
                            is_group_status: 'true',
                            origin: 'group_status'
                        }
                    }
                ]
            })
            return true
        }
    } catch (e) {
        console.error('[antiswgrup] ⚠️ Revoke group_status gagal, coba fallback delete:', e.message)
    }

    // 2. Fallback sendMessage delete standar
    try {
        await sock.sendMessage(groupJid, { delete: revokeKey })
        return true
    } catch (e2) {
        console.error('[antiswgrup] ❌ Fallback delete gagal:', e2.message)
        return false
    }
}

/**
 * Kick anggota dari grup dengan fallback format JID/LID dari metadata
 */
async function kickGroupMember(sock, groupJid, meta, actorInfo, actorParticipant) {
    var candidates = []
    if (actorParticipant?.id) candidates.push(actorParticipant.id)
    if (actorParticipant?.lid) candidates.push(actorParticipant.lid)
    if (actorParticipant?.jid) candidates.push(actorParticipant.jid)
    if (actorInfo?.primary) candidates.push(actorInfo.primary)
    if (actorInfo?.secondary) candidates.push(actorInfo.secondary)

    var uniqueTargets = [...new Set(candidates.filter(Boolean))]
    for (var i = 0; i < uniqueTargets.length; i++) {
        var target = uniqueTargets[i]
        try {
            await sock.groupParticipantsUpdate(groupJid, [target], 'remove')
            return { ok: true, kickedJid: target }
        } catch (err) {
            console.error(`[antiswgrup] ⚠️ Gagal kick target ${target}:`, err.message)
        }
    }
    return { ok: false, kickedJid: actorInfo?.primary || '' }
}

handler.all = async function (m) {
    try {
        if (!m || m.isBaileys || m.fromMe) return
        if (!m.chat?.endsWith('@g.us')) return

        if (!isGroupStatus(m)) return

        var groupJid = m.chat
        var chat = (global.db?.data?.chats && global.db.data.chats[groupJid]) || (typeof db !== 'undefined' && db?.data?.chats?.[groupJid]) || {}
        if (!chat.antiSwGrup) return

        var meta
        try {
            meta = await this.groupMetadata(groupJid)
        } catch (e) {
            console.error('[antiswgrup] ❌ Gagal ambil groupMetadata:', e.message)
            return
        }

        var participants = meta?.participants || []

        // Guard: enabler harus masih admin
        if (chat.antiSwGrup_enabledBy) {
            var enabler = findParticipant(participants, chat.antiSwGrup_enabledBy)
            var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
            if (!enablerIsAdmin) {
                chat.antiSwGrup = false
                delete chat.antiSwGrup_enabledBy
                return
            }
        }

        // Identifikasi pengirim status grup
        var senderInfo = getStatusSenderInfo(m)
        if (!senderInfo.primary && !senderInfo.secondary) {
            console.log('[antiswgrup] ⚠️ Tidak bisa identifikasi pengirim status grup:', JSON.stringify(m.key || {}))
            return
        }

        var actorP = findParticipant(participants, senderInfo.primary, senderInfo.secondary)
        var actorJid = actorP?.id || senderInfo.primary || senderInfo.secondary

        // Admin & owner kebal
        var actorIsAdmin = actorP?.admin === 'admin' || actorP?.admin === 'superadmin'
        var ownerDigits = extractDigits(global.nomorown || '')
        var actorDigits = extractDigits(actorJid) || extractDigits(senderInfo.primary) || extractDigits(senderInfo.secondary)
        var isOwner = Boolean(ownerDigits && actorDigits && ownerDigits === actorDigits)
        if (actorIsAdmin || isOwner) return

        // Bot harus admin
        var botJidRaw = this.user?.jid || this.user?.id || ''
        var botLidRaw = this.user?.lid || ''
        var botParticipant = findParticipant(participants, botJidRaw, botLidRaw)
        var isBotAdmin = botParticipant?.admin === 'admin' || botParticipant?.admin === 'superadmin'
        if (!isBotAdmin) {
            console.log(`[antiswgrup] ⚠️ Bot bukan admin di ${groupJid}, skip.`)
            return
        }

        // === 1. HAPUS STATUS GRUP ===
        var deleted = await deleteGroupStatusMessage(this, groupJid, m, actorJid)
        if (deleted) {
            console.log(`[antiswgrup] ✅ Hapus status grup dari ${actorJid} di ${groupJid}`)
        }

        // === 2. KICK PEMBUAT SW ===
        var kickRes = await kickGroupMember(this, groupJid, meta, senderInfo, actorP)
        var kicked = kickRes.ok
        if (kicked) {
            console.log(`[antiswgrup] 👢 Kick ${kickRes.kickedJid} dari ${groupJid}`)
        }

        // === 3. NOTIFIKASI ===
        var mentionTarget = actorP?.id || actorJid
        var mentionNum = extractDigits(mentionTarget) || mentionTarget.split('@')[0]
        var notif =
            `🚨 *SW GRUP TERDETEKSI* 🚨\n\n` +
            `👤 Pembuat status: @${mentionNum}\n` +
            `🗑️ Status: ${deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌'}\n` +
            `👢 Kick: ${kicked ? 'Berhasil ✅' : 'Gagal ❌'}\n\n` +
            `_Dilarang membuat status yang menampilkan grup ini._\n\n` +
            `_Fitur keamanan oleh Benniismael_`

        try {
            await this.sendMessage(groupJid, {
                text: notif,
                mentions: mentionTarget ? [mentionTarget] : []
            })
        } catch (e) {
            console.error('[antiswgrup] ⚠️ Gagal kirim notifikasi:', e.message)
        }
    } catch (err) {
        console.error('[antiswgrup] ❌ Error tak terduga:', err)
    }
}

module.exports = handler
