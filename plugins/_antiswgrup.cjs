var handler = m => m

/**
 * Deteksi Status Grup (SW Grup) yang lebih agresif
 */
function detectGroupStatus(m) {
	var groups = new Set()
	
	// Cek apakah ini status broadcast
	var isStatus = m.chat === 'status@broadcast' || m.key?.remoteJid === 'status@broadcast'
	if (!isStatus) return []

	// 1. Cek participant (siapa pembuatnya)
	var participant = m.key?.participant || m.participant || m.sender
	if (typeof participant === 'string' && participant.endsWith('@g.us')) {
		groups.add(participant)
	}
	if (typeof m.sender === 'string' && m.sender.endsWith('@g.us')) {
		groups.add(m.sender)
	}

	// 2. Cek ContextInfo (SW Grup biasanya menyimpan JID grup di sini)
	var msg = m.message || {}
	var contentTypes = ['extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']
	for (var k of contentTypes) {
		var content = msg[k]
		if (!content) continue
		var ctx = content.contextInfo
		if (ctx) {
			// Kadang grup ada di remoteJid atau participant
			if (ctx.remoteJid && ctx.remoteJid.endsWith('@g.us')) groups.add(ctx.remoteJid)
			if (ctx.participant && ctx.participant.endsWith('@g.us')) groups.add(ctx.participant)
			
			// groupMentions (Tag grup di status)
			if (Array.isArray(ctx.groupMentions)) {
				for (var g of ctx.groupMentions) {
					if (g?.groupJid) groups.add(g.groupJid)
				}
			}
		}
	}

	return [...groups]
}

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return

	var groupSources = detectGroupStatus(m)
	if (!groupSources.length) return

	var msg = m.message || {}
	var contextInfo = msg.extendedTextMessage?.contextInfo || msg.imageMessage?.contextInfo || msg.videoMessage?.contextInfo
	var actor = contextInfo?.participant || m.key?.participant || m.sender
	
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (actor === ownerJid || m.sender === ownerJid) return

	for (var groupJid of groupSources) {
		if (!groupJid.endsWith('@g.us')) continue

		var chat = db.data.chats[groupJid] || {}
		if (!chat.antiSwGrup) continue

		var meta
		try {
			meta = await this.groupMetadata(groupJid)
		} catch (e) {
			continue
		}

		// Guard: Fitur hanya aktif jika yang enable masih admin
		if (chat.antiSwGrup_enabledBy) {
			var enabler = meta.participants.find(p => p.id === chat.antiSwGrup_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin) {
				chat.antiSwGrup = false
				delete chat.antiSwGrup_enabledBy
				continue
			}
		}

		var isActorAdmin = false
		if (actor && !actor.endsWith('@g.us')) {
			var p = meta.participants.find(p => p.id === actor)
			isActorAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
		}
		
		var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
		var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'

		// === LAPIS 1 & 2: HAPUS STATUS ===
		var deleted = false
		try {
			await this.sendMessage('status@broadcast', { delete: m.key })
			deleted = true
		} catch (e) {
			try {
				await this.chatModify({ clear: { messages: [{ id: m.key, fromMe: false }] } }, 'status@broadcast')
				deleted = true
			} catch (e2) {
				console.log('[antiswgrup] Gagal hapus status via API:', e2.message)
			}
		}

		// === LAPIS 3: AKSI KE GRUP (KICK & NOTIF) ===
		if (deleted) {
			console.log(`[antiswgrup] Sukses hapus status grup di ${groupJid}`)
		} else {
			console.log(`[antiswgrup] API menolak hapus status, mengirim notifikasi ke grup.`)
		}

		// Jika bot admin, tendang pembuat status (jika dia bukan admin)
		if (isBotAdmin && actor && !isActorAdmin) {
			try {
				await this.groupParticipantsUpdate(groupJid, [actor], 'remove')
				await this.sendMessage(groupJid, {
					text: `🚨 *SW GRUP TERDETEKSI* 🚨\n\n@${actor.split('@')[0]} telah ditendang karena membuat Status Grup.\n\n_Fitur keamanan oleh Benniismael_`,
					mentions: [actor]
				})
			} catch (e) {
				console.error('[antiswgrup] Gagal kick:', e.message)
			}
		} else {
			// Jika bot bukan admin, atau pelakunya admin, kirim peringatan saja
			var warnText = isActorAdmin 
				? `⚠️ *SW GRUP TERDETEKSI* ⚠️\n\n@${actor.split('@')[0]}, kamu membuat Status Grup.\nKarena kamu *admin*, kamu tidak ditendang. Mohon patuhi aturan grup.`
				: `⚠️ *SW GRUP TERDETEKSI* ⚠️\n\nStatus grup telah dibuat. (Bot bukan admin, tidak bisa menghapus status atau menendang).`
			
			await this.sendMessage(groupJid, {
				text: warnText,
				mentions: actor && !actor.endsWith('@g.us') ? [actor] : []
			}).catch(() => {})
		}
	}
}

module.exports = handler
