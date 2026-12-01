var handler = m => m

var CONFIG = {
	WARN_DELETE_DELAY: 5000
}

/**
 * Deteksi Status Grup (SW Grup) seperti di UI WhatsApp.
 * @param {any} m
 * @returns {string[]} daftar JID grup yang membuat status ini
 */
function detectGroupStatus(m) {
	var groups = new Set()
	
	// Pastikan ini status broadcast
	var isStatus = m.chat === 'status@broadcast' || m.key?.remoteJid === 'status@broadcast'
	if (!isStatus) return []

	// 1. Cek key.participant atau key.remoteJid (Pengirim asli bisa berupa JID Grup)
	// Di WA, Status Grup dikirim oleh JID grup (xxx@g.us)
	var participant = m.key?.participant || m.participant || m.sender
	if (typeof participant === 'string' && participant.endsWith('@g.us')) {
		groups.add(participant)
	}

	// 2. Cek m.sender (jika bot menerjemahkan participant ke sender di smsg)
	if (typeof m.sender === 'string' && m.sender.endsWith('@g.us')) {
		groups.add(m.sender)
	}

	// 3. Cek contextInfo (kadang grup disimpan di sini)
	var msg = m.message || {}
	var contentTypes = ['extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']
	for (var k of contentTypes) {
		var content = msg[k]
		if (!content) continue
		
		var ctx = content.contextInfo
		if (ctx) {
			// Seringkali JID grup ada di remoteJid atau participant di contextInfo
			if (ctx.remoteJid && ctx.remoteJid.endsWith('@g.us')) groups.add(ctx.remoteJid)
			if (ctx.participant && ctx.participant.endsWith('@g.us')) groups.add(ctx.participant)
			
			// contextInfo.groupMentions (jika SW nge-tag grup lain)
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

	// === [BOTSTYLEE] Created by Benniismael ===
	const _sig = 'Benniismael@botstylee'

	var groupSources = detectGroupStatus(m)
	if (!groupSources.length) return

	// Pelaku sebenarnya yang mengirim status
	// Jika m.sender adalah grup, mungkin pelakunya ada di contextInfo
	var msg = m.message || {}
	var contextInfo = msg.extendedTextMessage?.contextInfo || msg.imageMessage?.contextInfo || msg.videoMessage?.contextInfo
	var actor = contextInfo?.participant || m.key?.participant || m.sender
	
	// Jika actor masih berupa JID grup, berarti kita tidak tahu siapa user-nya (anonim)
	// Tapi kita tetap bisa menghapus statusnya dari grup
	var isActorGroup = actor.endsWith('@g.us')

	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (actor === ownerJid || m.sender === ownerJid) return // Owner bot bypass

	for (var groupJid of groupSources) {
		// Jangan proses jika groupJid bukan grup yang valid
		if (!groupJid.endsWith('@g.us')) continue

		var chat = db.data.chats[groupJid] || {}
		if (!chat.antiSwGrup) continue

		var meta
		try {
			meta = await this.groupMetadata(groupJid)
		} catch (e) {
			continue // Metadata gagal, skip
		}

		// Guard enabler
		if (chat.antiSwGrup_enabledBy) {
			var enabler = meta.participants.find(p => p.id === chat.antiSwGrup_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin) {
				chat.antiSwGrup = false
				delete chat.antiSwGrup_enabledBy
				continue
			}
		}

		// Cek apakah actor adalah admin di grup tsb
		var isAdmin = false
		if (!isActorGroup) {
			var p = meta.participants.find(p => p.id === actor)
			isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
		}

		var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
		var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'

		// 1. HAPUS STATUS GRUP
		// Cara terbaik menghapus status grup adalah dengan menghapus pesan status tersebut
		try {
			await this.sendMessage('status@broadcast', { delete: m.key })
		} catch (e) {
			try {
				// Fallback untuk Status Grup
				await this.chatModify({
					clear: { messages: [{ id: m.key, fromMe: false }] }
				}, 'status@broadcast')
			} catch (e2) {
				console.log('[antiswgrup] Gagal menghapus status:', e2.message)
			}
		}

		// 2. Tentukan Tindakan
		if (isActorGroup || isAdmin) {
			// Jika pelaku tidak diketahui (isActorGroup) atau dia Admin → Hapus doang
			var warnMsg = await this.sendMessage(groupJid, {
				text: `⚠️ *SW GRUP TERDETEKSI* ⚠️\n\nStatus grup telah dihapus karena melanggar aturan.\n${isAdmin ? 'Karena kamu *admin*, kamu tidak dikeluarkan.' : '(Pengirim anonim, tidak bisa di-kick)'}\n\n_Fitur keamanan oleh Benniismael_`,
				mentions: isAdmin && !isActorGroup ? [actor] : []
			}).catch(() => null)
			
			if (warnMsg) {
				setTimeout(async () => {
					try { await this.sendMessage(groupJid, { delete: warnMsg.key }) } catch (e) {}
				}, CONFIG.WARN_DELETE_DELAY)
			}
		} else {
			// Pelaku adalah Member Biasa → Kick!
			if (isBotAdmin) {
				try {
					// Tendang pelaku
					await this.groupParticipantsUpdate(groupJid, [actor], 'remove')
					await this.sendMessage(groupJid, {
						text: `🚨 *SW GRUP TERDETEKSI* 🚨\n\n@${actor.split('@')[0]} telah ditendang karena membuat Status Grup.\n\n_Fitur keamanan oleh Benniismael_`,
						mentions: [actor]
					}).catch(() => {})
				} catch (e) {
					console.log('[antiswgrup] Gagal kick:', e.message)
				}
			} else {
				// Bot bukan admin
				var warnNoAdmin = await this.sendMessage(groupJid, {
					text: `⚠️ *SW GRUP TERDETEKSI* ⚠️\n\n@${actor.split('@')[0]} telah membuat Status Grup.\nStatus telah dihapus. (Bot bukan admin, tidak bisa kick.)\n\n_Fitur keamanan oleh Benniismael_`,
					mentions: [actor]
				}).catch(() => null)
				if (warnNoAdmin) {
					setTimeout(async () => {
						try { await this.sendMessage(groupJid, { delete: warnNoAdmin.key }) } catch (e) {}
					}, CONFIG.WARN_DELETE_DELAY)
				}
			}
		}
	}
}

module.exports = handler
