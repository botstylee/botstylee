var handler = m => m

var CONFIG = {
	WARN_DELETE_DELAY: 5000
}

/**
 * Deteksi Status Grup (SW Grup) yang BENAR di Baileys 7.x.
 * Status grup dikirim ke JID grup (xxx@g.us), dibungkus groupStatusMessageV2.
 */
function detectGroupStatus(m) {
	var groups = new Set()
	
	// Cek apakah ini pesan status grup (bukan status broadcast biasa)
	var msg = m.message || {}
	var isGroupStatus = false

	// 1. Cek groupStatusMessageV2 (format utama status grup di Baileys 7.x)
	var innerMessage = msg.groupStatusMessageV2?.message || msg.groupStatusMessage?.message
	if (innerMessage) {
		isGroupStatus = true
		// JID grup ada di key.remoteJid (karena dikirim ke JID grup)
		if (m.key?.remoteJid && m.key.remoteJid.endsWith('@g.us')) {
			groups.add(m.key.remoteJid)
		}
		// Cek juga di contextInfo.isGroupStatus sebagai cadangan
		var ctx = innerMessage.extendedTextMessage?.contextInfo 
			|| innerMessage.imageMessage?.contextInfo 
			|| innerMessage.videoMessage?.contextInfo
		if (ctx?.isGroupStatus && m.key?.remoteJid?.endsWith('@g.us')) {
			groups.add(m.key.remoteJid)
		}
	}

	// 2. Fallback: cek contextInfo.isGroupStatus langsung di message (jika tidak dibungkus V2)
	if (!isGroupStatus) {
		var contentTypes = ['extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']
		for (var k of contentTypes) {
			var content = msg[k]
			if (content?.contextInfo?.isGroupStatus) {
				// Untuk SW grup, remoteJid adalah JID grup
				if (m.key?.remoteJid?.endsWith('@g.us')) {
					groups.add(m.key.remoteJid)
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

	var sender = m.sender
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	if (sender === ownerJid) return // Owner bot bypass

	for (var groupJid of groupSources) {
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

		// Cek status admin pengirim
		var p = meta.participants.find(p => p.id === sender)
		var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
		var isGroupOwner = meta.owner === sender || meta.subjectOwner === sender

		var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
		var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'

		// 1. HAPUS PESAN STATUS GRUP
		// Untuk status grup, kita hapus pesan di chat grup itu sendiri (bukan status@broadcast)
		try {
			await this.sendMessage(groupJid, { delete: m.key })
		} catch (e) {
			console.log('[antiswgrup] Gagal hapus status grup:', e.message)
		}

		// 2. Tentukan Tindakan
		if (isAdmin || isGroupOwner) {
			// Admin/Owner grup: hapus saja, tidak kick
			var warnAdmin = await this.sendMessage(groupJid, {
				text: `⚠️ *SW GRUP TERDETEKSI* ⚠️\n\n@${sender.split('@')[0]}, kamu mengirim Status Grup.\n\nStatus telah dihapus. Karena kamu *admin*, kamu tidak dikeluarkan.\n\n_Fitur keamanan oleh Benniismael_`,
				mentions: [sender]
			}).catch(() => null)
			if (warnAdmin) {
				setTimeout(async () => {
					try { await this.sendMessage(groupJid, { delete: warnAdmin.key }) } catch (e) {}
				}, CONFIG.WARN_DELETE_DELAY)
			}
		} else {
			// Member biasa: kick jika bot admin
			if (isBotAdmin) {
				try {
					await this.groupParticipantsUpdate(groupJid, [sender], 'remove')
					await this.sendMessage(groupJid, {
						text: `🚨 *SW GRUP TERDETEKSI* 🚨\n\n@${sender.split('@')[0]} telah ditendang karena membuat Status Grup.\n\n_Fitur keamanan oleh Benniismael_`,
						mentions: [sender]
					}).catch(() => {})
				} catch (e) {
					console.log('[antiswgrup] Gagal kick:', e.message)
				}
			} else {
				var warnNoAdmin = await this.sendMessage(groupJid, {
					text: `⚠️ *SW GRUP TERDETEKSI* ⚠️\n\n@${sender.split('@')[0]} telah membuat Status Grup.\nStatus telah dihapus. (Bot bukan admin, tidak bisa kick.)\n\n_Fitur keamanan oleh Benniismael_`,
					mentions: [sender]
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
