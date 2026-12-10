var handler = m => m

// ============================================================
//  _antimedia.cjs — Anti Media (gambar/video/sticker/dokumen/audio)
//  Diperbaiki: deteksi media dari isi pesan (bukan cuma m.mtype)
//  Teks peringatan diperbaiki + kick terverifikasi
// ============================================================

var CONFIG = {
	WARN_DELETE_DELAY: 5000,
	MAX_MEDIA_PER_MINUTE: 3,
	CLEANUP_INTERVAL: 60000,
	MEDIA_TTL: 120000
}

var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var mediaMap = new Map()
var lastNotif = new Map()
var metaCache = new Map()

setInterval(function() {
	var now = Date.now()
	for (var entry of mediaMap) {
		var key = entry[0], v = entry[1]
		if (now - v.first > CONFIG.MEDIA_TTL) mediaMap.delete(key)
	}
}, CONFIG.CLEANUP_INTERVAL).unref()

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

function unwrapMessage(raw) {
	var curr = raw, depth = 0
	while (curr && typeof curr === 'object' && depth < 6) {
		depth++
		if (curr.ephemeralMessage?.message) { curr = curr.ephemeralMessage.message; continue }
		if (curr.viewOnceMessage?.message) { curr = curr.viewOnceMessage.message; continue }
		if (curr.viewOnceMessageV2?.message) { curr = curr.viewOnceMessageV2.message; continue }
		if (curr.viewOnceMessageV2Extension?.message) { curr = curr.viewOnceMessageV2Extension.message; continue }
		if (curr.documentWithCaptionMessage?.message) { curr = curr.documentWithCaptionMessage.message; continue }
		if (curr.editedMessage?.message) { curr = curr.editedMessage.message; continue }
		break
	}
	return curr || {}
}

// Deteksi media dari isi pesan (bukan cuma m.mtype)
function detectMedia(m) {
	var base = unwrapMessage(m.message || {})
	if (base.imageMessage) return { type: 'image', label: 'Gambar' }
	if (base.videoMessage) return { type: 'video', label: 'Video' }
	if (base.stickerMessage) return { type: 'sticker', label: 'Stiker' }
	if (base.audioMessage) return { type: 'audio', label: 'Audio/VN' }
	if (base.documentMessage || base.documentWithCaptionMessage) return { type: 'document', label: 'Dokumen' }
	if (base.ptvMessage) return { type: 'video', label: 'Video PTV' }
	// Fallback ke m.mtype
	var mtype = m.mtype || ''
	if (/image/i.test(mtype)) return { type: 'image', label: 'Gambar' }
	if (/video/i.test(mtype)) return { type: 'video', label: 'Video' }
	if (/sticker/i.test(mtype)) return { type: 'sticker', label: 'Stiker' }
	if (/audio/i.test(mtype)) return { type: 'audio', label: 'Audio/VN' }
	if (/document/i.test(mtype)) return { type: 'document', label: 'Dokumen' }
	return null
}

handler.all = async function(m) {
	try {
		if (m.isBaileys || m.fromMe) return
		if (!m.chat || !String(m.chat).endsWith('@g.us')) return

		var db = global.db
		var chat = (db?.data?.chats || {})[m.chat] || {}
		if (!chat.antiMedia) return

		var mediaInfo = detectMedia(m)
		if (!mediaInfo) return

		var meta = await getMeta(this, m.chat)
		if (!meta?.participants) return

		// Guard: enabler harus admin
		if (chat.antiMedia_enabledBy) {
			var enabler = findParticipant(meta, chat.antiMedia_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
				chat.antiMedia = false
				delete chat.antiMedia_enabledBy
				return
			}
		}

		var sender = m.sender || ''
		var p = findParticipant(meta, sender)
		var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
		if (isAdmin || isOwnerJid(sender)) return

		var botRaw = this.user?.id || this.user?.jid || ''
		var botP = findParticipant(meta, botRaw)
		var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'

		// Hapus media
		var deleted = false
		try { await this.sendMessage(m.chat, { delete: m.key }); deleted = true } catch (e) {}

		// Hitung media per menit
		var key = m.chat + ':' + sender
		var now = Date.now()
		var entry = mediaMap.get(key)
		if (!entry || (now - entry.first) > 60000) entry = { count: 0, first: now }
		entry.count++
		mediaMap.set(key, entry)

		// Kick kalau melebihi batas
		if (entry.count >= CONFIG.MAX_MEDIA_PER_MINUTE && isBotAdmin) {
			try {
				await this.groupParticipantsUpdate(m.chat, [sender], 'remove')
			} catch (e) {}
			// Verifikasi
			await new Promise(r => setTimeout(r, 2500))
			try {
				var meta2 = await this.groupMetadata(m.chat)
				if (findParticipant(meta2, sender)) {
					await this.groupParticipantsUpdate(m.chat, [sender], 'remove')
				}
			} catch (e) {}

			mediaMap.delete(key)

			var nowK = Date.now()
			if (!lastNotif.has(m.chat) || (nowK - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
				lastNotif.set(m.chat, nowK)
				var notifKick = '🚨 *MEDIA BERLEBIH — KICK!* 🚨\n\n' +
					'@' + sender.split('@')[0] + ' telah dikeluarkan dari *' + (meta.subject || 'grup ini') + '* karena mengirim ' + mediaInfo.label + ' sebanyak ' + entry.count + 'x dalam 1 menit — padahal media sudah dilarang di grup ini.\n\n' +
					'🗑️ *Media terakhir:* Dihapus ✅\n' +
					'👢 *Sanksi:* Dikeluarkan ✅\n' +
					'🕒 *Waktu:* ' + new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB\n\n' +
					'⚠️ *Peringatan:* Media (gambar, video, stiker, dokumen, audio) tidak diizinkan di grup ini. Batas ' + CONFIG.MAX_MEDIA_PER_MINUTE + 'x per menit. Melebihi batas = dikeluarkan! 🚫\n\n' +
					FOOTER
				try { await this.sendMessage(m.chat, { text: notifKick, mentions: [sender] }) } catch (e) {}
			}
			return
		}

		// Peringatan
		var nowW = Date.now()
		if (!lastNotif.has(m.chat) || (nowW - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
			lastNotif.set(m.chat, nowW)
			// FIX: tambah '+' setelah split('@')[0]
			var notifWarn = '⚠️ *MEDIA DILARANG* ⚠️\n\n' +
				'@' + sender.split('@')[0] + ', ' + mediaInfo.label + ' tidak diizinkan di *' + (meta.subject || 'grup ini') + '*. Pesanmu sudah dihapus.\n\n' +
				'📊 *Media terkirim:* ' + entry.count + '/' + CONFIG.MAX_MEDIA_PER_MINUTE + ' per menit\n' +
				'🗑️ *Status:* ' + (deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌') + '\n' +
				'⚠️ *Batas ' + CONFIG.MAX_MEDIA_PER_MINUTE + 'x = kick!*\n\n' +
				FOOTER
			var warnMsg = null
			try { warnMsg = await this.sendMessage(m.chat, { text: notifWarn, mentions: [sender] }) } catch (e) {}
			if (warnMsg) {
				setTimeout(async () => {
					try { await this.sendMessage(m.chat, { delete: warnMsg.key }) } catch (e) {}
				}, CONFIG.WARN_DELETE_DELAY)
			}
		}
	} catch (e) {
		console.error('[antimedia] Error:', e?.message || e)
	}
}

handler.group = true
module.exports = handler
