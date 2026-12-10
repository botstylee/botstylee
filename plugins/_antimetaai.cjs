var handler = m => m

// ============================================================
//  _antimetaai.cjs — Anti Meta AI (nomor +1313555xxxxx)
//  Dua jalur deteksi:
//   1. Stub 27 (seseorang menambahkan Meta AI ke grup)
//   2. Pesan masuk dari nomor Meta AI (di grup)
//  + kick terverifikasi
// ============================================================

var META_AI_PREFIX = '1313555'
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
		if (!chat.antiMetaAI) return

		var meta = await getMeta(this, m.chat)
		if (!meta?.participants) return

		// Guard: enabler harus admin
		if (chat.antiMetaAI_enabledBy) {
			var enabler = findParticipant(meta, chat.antiMetaAI_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
				chat.antiMetaAI = false
				delete chat.antiMetaAI_enabledBy
				return
			}
		}

		var botRaw = this.user?.id || this.user?.jid || ''
		var botP = findParticipant(meta, botRaw)
		var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'

		// ── JALUR 1: Stub 27 — seseorang menambahkan member ──
		if (m.messageStubType === 27) {
			var newMembers = m.messageStubParameters || []
			var actor = m.sender || ''

			var actorP = findParticipant(meta, actor)
			var actorIsAdmin = actorP?.admin === 'admin' || actorP?.admin === 'superadmin'
			if (actorIsAdmin || isOwnerJid(actor)) return

			for (var i = 0; i < newMembers.length; i++) {
				var jid = newMembers[i]
				if (!jid || !jid.startsWith(META_AI_PREFIX)) continue

				// Hapus pesan sistem
				try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

				// Kick Meta AI + pelaku
				var kickedAI = false, kickedActor = false
				if (isBotAdmin) {
					try { await this.groupParticipantsUpdate(m.chat, [jid], 'remove'); kickedAI = true } catch (e) {}
					try { await this.groupParticipantsUpdate(m.chat, [actor], 'remove'); kickedActor = true } catch (e) {}
				}

				var now = Date.now()
				if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
					lastNotif.set(m.chat, now)
					var actorNum = actor.split('@')[0].split(':')[0]
					var groupName = meta.subject || 'grup ini'
					var waktu = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })

					var notif = '🚨 *META AI TERDETEKSI!* 🚨\n\n' +
						'Awas! Seseorang mencoba menyusupkan *Meta AI* (nomor ' + META_AI_PREFIX + 'xxxxx) ke dalam *' + groupName + '*. Meta AI adalah asisten buatan Meta yang bisa membaca percakapan grup — ini pelanggaran privasi serius! 🛡️\n\n' +
						'👤 *Pelaku:* @' + actorNum + '\n' +
						'🤖 *Meta AI:* ' + (kickedAI ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n' +
						'👢 *Pelaku:* ' + (kickedActor ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n' +
						'🕒 *Waktu:* ' + waktu + ' WIB\n\n' +
						'⚠️ *Peringatan:* Menambahkan Meta AI atau asisten AI lain ke grup tanpa izin dilarang keras. Nomor Meta AI dan pelaku akan langsung dikeluarkan. Jaga privasi grup Anda! 🚫\n\n' +
						FOOTER

					try { await this.sendMessage(m.chat, { text: notif, mentions: [actor] }) } catch (e) {}
				}
				return
			}
		}

		// ── JALUR 2: Pesan masuk dari nomor Meta AI ──
		var senderNum = (m.sender || '').split('@')[0].split(':')[0]
		if (senderNum.startsWith(META_AI_PREFIX)) {
			// Hapus pesan
			try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

			// Kick Meta AI
			var kickedAI2 = false
			if (isBotAdmin) {
				try { await this.groupParticipantsUpdate(m.chat, [m.sender], 'remove'); kickedAI2 = true } catch (e) {}
			}

			var now2 = Date.now()
			if (!lastNotif.has(m.chat) || (now2 - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
				lastNotif.set(m.chat, now2)
				var groupName2 = meta.subject || 'grup ini'
				var waktu2 = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })

				var notif2 = '🚨 *META AI TERDETEKSI!* 🚨\n\n' +
					'Pesan dari *Meta AI* (' + META_AI_PREFIX + 'xxxxx) terdeteksi di *' + groupName2 + '*. Meta AI adalah asisten buatan Meta yang bisa membaca percakapan grup — ini pelanggaran privasi serius! 🛡️\n\n' +
					'🤖 *Meta AI:* ' + (kickedAI2 ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n' +
					'🗑️ *Pesan:* Dihapus ✅\n' +
					'🕒 *Waktu:* ' + waktu2 + ' WIB\n\n' +
					'⚠️ *Peringatan:* Meta AI tidak diizinkan di grup ini. Nomor AI akan langsung dikeluarkan dan pesannya dihapus. Jaga privasi grup Anda! 🚫\n\n' +
					FOOTER

				try { await this.sendMessage(m.chat, { text: notif2 }) } catch (e) {}
			}
		}
	} catch (e) {
		console.error('[antimetaai] Error:', e?.message || e)
	}
}

handler.group = true
module.exports = handler
