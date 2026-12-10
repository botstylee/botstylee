var handler = m => m

// ============================================================
//  _antivirus.cjs — Anti Virus / Payload Berbahaya
//  Perbaikan kritis: versi lama return kalau metadata gagal
//  → pesan virus TIDAK dihapus. Sekarang hapus DULU, cek
//  admin belakangan. Kick terverifikasi + notif grup + lapor owner.
// ============================================================

var CONFIG = {
	maxTextLength: 2000,
	maxMentions: 20,
	maxNestedDepth: 6,
	maxNullBytes: 2,
	burstWindowMs: 10000,
	burstThreshold: 3,
	autoKick: true,
	autoBlock: false,
	revokeForEveryone: true,
	notifyOwner: true,
	dropRequestId: true
}

var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var burstMap = new Map()
var lastNotif = new Map()
var metaCache = new Map()

setInterval(function() {
	var now = Date.now()
	for (var entry of burstMap) {
		var k = entry[0], v = entry[1]
		if (now - v.first > CONFIG.burstWindowMs * 3) burstMap.delete(k)
	}
}, 60000).unref()

function normalizeJid(jid) {
	if (!jid || typeof jid !== 'string') return ''
	var at = jid.split('@')
	if (at.length < 2) return jid
	return at[0].split(':')[0] + '@' + at[1]
}

function findParticipant(meta, jid) {
	if (!jid || !meta?.participants) return null
	var norm = normalizeJid(jid)
	var num = jid.split('@')[0].split(':')[0]
	return meta.participants.find(function(p) {
		if (!p) return false
		if (p.id === jid || p.lid === jid || p.jid === jid) return true
		if (norm && (normalizeJid(p.id) === norm || normalizeJid(p.lid || '') === norm || normalizeJid(p.jid || '') === norm)) return true
		var pnum = (p.id || '').split('@')[0].split(':')[0]
		return !!(num && pnum === num)
	}) || null
}

function isOwnerJid(jid) {
	var norm = normalizeJid(jid)
	var ownerNum = String(global.nomorown || '').replace(/\D/g, '')
	if (ownerNum && norm && norm.includes(ownerNum)) return true
	var owners = global.owner || []
	for (var i = 0; i < owners.length; i++) {
		var o = owners[i]
		var oNum = Array.isArray(o) ? (o[0] || '') : o
		oNum = String(oNum).replace(/\D/g, '')
		if (oNum && norm && norm.includes(oNum)) return true
	}
	return false
}

async function getMeta(conn, chat) {
	var cached = metaCache.get(chat)
	if (cached && (Date.now() - cached.at) < META_CACHE_MS) return cached.meta
	try {
		var meta = await conn.groupMetadata(chat)
		metaCache.set(chat, { meta: meta, at: Date.now() })
		return meta
	} catch (e) { return null }
}

function analyzePayload(m) {
	var msg = m.message
	if (!msg) return null

	if (CONFIG.dropRequestId && (m.key?.requestId || msg.protocolMessage?.requestId)) {
		return { reason: 'spoofed_upsert_requestId', severity: 'critical', spoofed: true }
	}

	if (m.text && m.text.length >= CONFIG.maxTextLength)
		return { reason: 'text_overflow', severity: 'high' }

	if (m.text) {
		var ctrl = (m.text.match(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g) || []).length
		if (ctrl >= CONFIG.maxNullBytes)
			return { reason: 'control_char_injection', severity: 'critical' }
	}

	if ((m.mentionedJid?.length || 0) >= CONFIG.maxMentions)
		return { reason: 'mass_mention', severity: 'high' }

	var depth = 0, cur = msg
	while (cur && typeof cur === 'object' && depth < 60) {
		var keys = Object.keys(cur)
		if (keys.length === 1 && keys[0].endsWith('Message')) {
			cur = cur[keys[0]]
			depth++
		} else break
	}
	if (depth >= CONFIG.maxNestedDepth)
		return { reason: 'deep_nesting', severity: 'critical' }

	var mediaKeys = ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage']
	for (var k of mediaKeys) {
		if (msg[k]) {
			var md = msg[k]
			if (md.fileLength && Number(md.fileLength) < 100)
				return { reason: 'corrupt_media_metadata', severity: 'high' }
			if (md.url && /[\x00-\x1F]/.test(md.url))
				return { reason: 'malicious_media_url', severity: 'critical' }
		}
	}

	if (msg.protocolMessage?.placeholderResendMessage)
		return { reason: 'protocol_spoofing', severity: 'critical' }

	return null
}

function checkBurst(sender) {
	var now = Date.now()
	var entry = burstMap.get(sender) || { count: 0, first: now }
	if (now - entry.first > CONFIG.burstWindowMs) {
		entry.count = 0
		entry.first = now
	}
	entry.count++
	burstMap.set(sender, entry)
	return entry.count >= CONFIG.burstThreshold
}

handler.all = async function(m) {
	try {
		if (m.key?.fromMe || !m.message) return

		var det = analyzePayload(m)
		if (!det) return
		var isBurst = checkBurst(m.sender)

		var isGroup = m.chat && String(m.chat).endsWith('@g.us')
		var sender = m.sender || ''

		// 1. HAPUS PESAN DULU (sebelum cek admin — jangan sampai virus lolos)
		var deleted = false
		try {
			await this.sendMessage(m.chat, { delete: m.key })
			deleted = true
		} catch (e) {}

		var isSenderAdmin = false
		var isBotAdmin = false
		var meta = null
		var groupName = 'chat'

		if (isGroup) {
			meta = await getMeta(this, m.chat)
			if (meta?.participants) {
				var p = findParticipant(meta, sender)
				isSenderAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
				groupName = meta.subject || 'grup ini'

				var botRaw = this.user?.id || this.user?.jid || ''
				var botP = findParticipant(meta, botRaw)
				isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
			}
		}

		// Admin/owner kebal
		if (isSenderAdmin || isOwnerJid(sender)) {
			console.log('[antivirus] Skip kick/block ' + sender + ' — admin/owner')
			return
		}

		// 2. KICK (terverifikasi)
		var kicked = false
		if (isGroup && CONFIG.autoKick && sender && !det.spoofed && isBotAdmin) {
			try {
				await this.groupParticipantsUpdate(m.chat, [sender], 'remove')
				kicked = true
			} catch (e) {}
			if (kicked) {
				await new Promise(r => setTimeout(r, 2500))
				try {
					var meta2 = await this.groupMetadata(m.chat)
					if (findParticipant(meta2, sender)) {
						await this.groupParticipantsUpdate(m.chat, [sender], 'remove')
					}
				} catch (e) {}
			}
		}

		// 3. BLOCK
		if (CONFIG.autoBlock && det.severity === 'critical' && !m.key.fromMe && sender && !det.spoofed) {
			try { await this.updateBlockStatus(sender, 'block') } catch (e) {}
		}

		// 4. Notif grup
		var now = Date.now()
		if (isGroup && (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN)) {
			lastNotif.set(m.chat, now)
			var level = isBurst ? 'BURST' : det.severity.toUpperCase()
			var notif = '🛡️ *ANTIVIRUS — PESAN BERBAHAYA* 🛡️\n\n' +
				'Pesan berbahaya terdeteksi di *' + groupName + '* dan telah dinetralisir! 🛡️\n\n' +
				'👤 *Pelaku:* @' + sender.split('@')[0] + '\n' +
				'🔍 *Ancaman:* ' + det.reason + '\n' +
				'⚠️ *Level:* ' + level + '\n' +
				'🗑️ *Pesan:* ' + (deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌') + '\n' +
				'👢 *Sanksi:* ' + (kicked ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n' +
				'🕒 *Waktu:* ' + new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB\n\n' +
				'⚠️ *Peringatan:* Pesan berbahaya (virus, crash payload, spoofing) dilarang keras. Pelaku akan dikeluarkan dan diblokir. Jaga keamanan grup! 🚫\n\n' +
				FOOTER
			try { await this.sendMessage(m.chat, { text: notif, mentions: [sender] }) } catch (e) {}
		}

		// 5. Lapor owner
		if (CONFIG.notifyOwner) {
			var ownerNum = String(global.nomorown || '').replace(/\D/g, '')
			if (!ownerNum) {
				var owners = global.owner || []
				if (owners.length) ownerNum = String(Array.isArray(owners[0]) ? owners[0][0] : owners[0]).replace(/\D/g, '')
			}
			if (ownerNum) {
				try {
					await this.sendMessage(ownerNum + '@s.whatsapp.net', {
						text: '🛡️ *LAPORAN ANTIVIRUS*\n\nGrup: ' + groupName + '\nPelaku: ' + sender + '\nAncaman: ' + det.reason + '\nLevel: ' + (isBurst ? 'BURST' : det.severity.toUpperCase()) + '\nDihapus: ' + (deleted ? 'Ya' : 'Tidak') + '\nDikeluarkan: ' + (kicked ? 'Ya' : 'Tidak') + '\n\n' + FOOTER
					})
				} catch (e) {}
			}
		}
	} catch (e) {
		console.error('[antivirus] Error:', e?.message || e)
	}
}

module.exports = handler
