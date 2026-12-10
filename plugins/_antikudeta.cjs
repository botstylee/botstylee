var handler = m => m

// ============================================================
//  _antikudeta.cjs — Anti Kudeta (perubahan admin tanpa izin)
//  Perbaikan kritis: stub type BENAR — 29=PROMOTE, 30=DEMOTE
//  (versi lama pakai 28/29 yang salah — 28 itu REMOVE/kick)
//  + struktur admin dipulihkan otomatis
// ============================================================

var KUDETA_STUBS = [29, 30] // 29=promote, 30=demote
var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var lastNotif = new Map()
var metaCache = new Map()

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

handler.all = async function(m) {
	try {
		if (m.isBaileys || m.fromMe) return
		if (!m.chat || !String(m.chat).endsWith('@g.us')) return

		var db = global.db
		var chat = (db?.data?.chats || {})[m.chat] || {}
		if (!chat.antiKudeta) return

		var isStubKudeta = KUDETA_STUBS.includes(m.messageStubType)
		if (!isStubKudeta) return

		var meta = await getMeta(this, m.chat)
		if (!meta?.participants) return

		// Guard: enabler harus masih admin
		if (chat.antiKudeta_enabledBy) {
			var enabler = findParticipant(meta, chat.antiKudeta_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
				chat.antiKudeta = false
				delete chat.antiKudeta_enabledBy
				return
			}
		}

		var actor = m.sender || ''
		var stubParams = m.messageStubParameters || []
		var targetJid = stubParams[0] || ''
		var action = m.messageStubType === 29 ? 'promote' : 'demote'

		var actorP = findParticipant(meta, actor)
		var actorIsAdmin = actorP?.admin === 'admin' || actorP?.admin === 'superadmin'

		// Admin & owner kebal
		if (actorIsAdmin || isOwnerJid(actor)) {
			console.log('[antikudeta] Admin/owner ' + actor + ' ubah admin — skip')
			return
		}

		// Bot harus admin
		var botRaw = this.user?.id || this.user?.jid || ''
		var botP = findParticipant(meta, botRaw)
		var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
		if (!isBotAdmin) {
			console.log('[antikudeta] Bot bukan admin')
			return
		}

		console.log('[antikudeta] Kudeta oleh ' + actor + ' | target: ' + targetJid + ' | aksi: ' + action)

		// 1. KICK PELAKU
		var kicked = false
		try {
			await this.groupParticipantsUpdate(m.chat, [actor], 'remove')
			kicked = true
		} catch (e) {
			console.error('[antikudeta] Gagal kick pelaku:', e?.message || e)
		}

		// 2. PULIHKAN STRUKTUR ADMIN
		var restored = false
		if (targetJid && normalizeJid(targetJid) !== normalizeJid(actor)) {
			try {
				if (action === 'promote') {
					await this.groupParticipantsUpdate(m.chat, [targetJid], 'demote')
					restored = true
					console.log('[antikudeta] Demote balik ' + targetJid)
				} else {
					await this.groupParticipantsUpdate(m.chat, [targetJid], 'promote')
					restored = true
					console.log('[antikudeta] Promote balik ' + targetJid)
				}
			} catch (e) {
				console.error('[antikudeta] Gagal pulihkan:', e?.message || e)
			}
		}

		// 3. NOTIFIKASI
		var now = Date.now()
		if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
			lastNotif.set(m.chat, now)
			var actorNum = actor.split('@')[0].split(':')[0]
			var targetNum = targetJid ? targetJid.split('@')[0].split(':')[0] : ''
			var groupName = meta.subject || 'grup ini'
			var waktu = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })

			var notif = '🚨 *KUDETA ADMIN TERDETEKSI!* 🚨\n\n' +
				'Hai! Ada yang berani mengubah struktur admin di *' + groupName + '* tanpa izin. Tindakan ini tercatat dan ditindak tegas. 🛡️\n\n' +
				'👤 *Pelaku:* @' + actorNum + '\n' +
				'🎯 *Target:* ' + (targetNum ? '@' + targetNum : '-') + '\n' +
				'⚡ *Aksi ilegal:* ' + (action === 'promote' ? 'Menambah admin' : 'Menurunkan admin') + '\n' +
				'👢 *Pelaku:* ' + (kicked ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n' +
				'🔄 *Struktur admin:* ' + (restored ? 'Dipulihkan ✅' : 'Gagal dipulihkan ❌') + '\n' +
				'🕒 *Waktu:* ' + waktu + ' WIB\n\n' +
				'⚠️ *Peringatan:* Mengubah struktur admin grup tanpa seizin admin yang berwenang adalah pelanggaran serius. Pelaku akan langsung dikeluarkan dan struktur admin dipulihkan ke kondisi semula. Tidak ada toleransi untuk kudeta! 🚫\n\n' +
				FOOTER

			try {
				var mentions = [actor]
				if (targetJid) mentions.push(targetJid)
				await this.sendMessage(m.chat, { text: notif, mentions: mentions })
			} catch (e) {
				console.error('[antikudeta] Gagal kirim notif:', e?.message || e)
			}
		}
	} catch (e) {
		console.error('[antikudeta] Error:', e?.message || e)
	}
}

handler.group = true
module.exports = handler
