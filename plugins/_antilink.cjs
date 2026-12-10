// ============================================================
//  _antilink.cjs — Anti Link Grup WhatsApp (KHUSUS link grup)
//  Dikeraskan & diperkuat:
//   • Regex ketat khusus chat.whatsapp.com
//   • Sender kuat (anti-LID / sender undefined)
//   • Hapus + kick terverifikasi per tahap
//   • Notif anti-spam (cooldown per pengirim)
//   • Opsi izinkan link grup sendiri
// ============================================================

var handler = m => m

// ── OPSI ────────────────────────────────────────────────────
// Izinkan link undangan grup INI sendiri?
//   false = SEMUA link grup ditendang, termasuk link grup ini (PALING KETAT)
//   true  = link grup lain ditendang, link grup ini sendiri diizinkan
var ALLOW_OWN_GROUP_LINK = false

// Berapa detik notifikasi dibatasi per pengirim (anti-spam kalau kick gagal)
var NOTIF_COOLDOWN = 10 * 1000

// ── REGEX: HANYA link grup WhatsApp ─────────────────────────
// Cocok:  chat.whatsapp.com/KODE
//         https://chat.whatsapp.com/KODE
//         chat.whatsapp.com/invite/KODE
var linkRegex = /(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{10,})/gi

// Notif terakhir per pengirim
var lastNotif = new Map()

// Cache kode undangan grup sendiri (5 menit)
var ownCodeCache = new Map()
var OWN_CODE_TTL = 5 * 60 * 1000

async function getOwnGroupCode(conn, chat) {
	var cached = ownCodeCache.get(chat)
	if (cached && (Date.now() - cached.at) < OWN_CODE_TTL) return cached.code
	try {
		var code = await conn.groupInviteCode(chat)
		ownCodeCache.set(chat, {
			code,
			at: Date.now()
		})
		return code
	} catch (e) {
		return null
	}
}

// Buang device-part ":xx" dari JID → "628xxx@s.whatsapp.net"
function normalizeJid(jid) {
	if (!jid || typeof jid !== 'string') return ''
	var parts = jid.split('@')
	if (parts.length < 2) return jid
	return parts[0].split(':')[0] + '@' + parts[1]
}

handler.before = async function(m, {
	conn,
	isAdmin,
	isBotAdmin,
	isOwner,
	participants,
	groupMetadata
}) {
	try {
		if (m.isBaileys && m.fromMe) return true
		if (!m.isGroup) return false

		var chat = db.data.chats[m.chat] || {}
		if (!chat.antiLink) return true

		// ── 0. Deteksi link grup di teks pesan ──
		var text = m.text || ''
		var found = text.match(linkRegex)
		linkRegex.lastIndex = 0 // reset state regex /g
		if (!found || !found.length) return true

		// Opsi: link grup ini sendiri diizinkan
		if (ALLOW_OWN_GROUP_LINK) {
			var ownCode = await getOwnGroupCode(conn, m.chat)
			if (ownCode) {
				var allOwn = found.every(u => u.includes('/' + ownCode))
				if (allOwn) return true
			}
		}

		// ── Sender kuat: sender → key.participant → participant ──
		var rawSender = m.sender || (m.key && m.key.participant) || m.participant || ''
		var sender = normalizeJid(rawSender)

		// Daftar anggota (JID asli yang sah untuk di-kick)
		var plist = Array.isArray(participants) && participants.length ?
			participants :
			((groupMetadata && groupMetadata.participants) || [])

		if (!sender) {
			// Pengirim tidak terdeteksi — pesan TETAP dihapus, kick dilewati
			console.log('[antilink] sender tidak terdeteksi — pesan dihapus saja')
			try {
				await conn.sendMessage(m.chat, {
					delete: m.key
				})
			} catch (e) {
				console.error('[antilink] gagal hapus (sender unknown):', e && e.message || e)
			}
			return true
		}

		var senderP = plist.find(p => normalizeJid(p.id) === sender)
		// Target kick = JID persis dari metadata grup (paling aman untuk remove)
		var kickTarget = senderP ? senderP.id : sender

		// ── Guard: yang mengaktifkan fitur harus masih admin ──
		if (chat.antiLink_enabledBy) {
			try {
				var enabler = plist.find(p => normalizeJid(p.id) === normalizeJid(chat.antiLink_enabledBy))
				var enablerIsAdmin = enabler && (enabler.admin === 'admin' || enabler.admin === 'superadmin')
				if (!enablerIsAdmin && !isOwner) {
					chat.antiLink = false
					delete chat.antiLink_enabledBy
					return true
				}
			} catch (e) {}
		}

		// ── Kebal: admin grup / owner bot / bot itu sendiri ──
		var senderIsAdmin = isAdmin || (senderP && (senderP.admin === 'admin' || senderP.admin === 'superadmin'))
		var botJid = normalizeJid((conn.user && (conn.user.id || conn.user.jid)) || '')
		if (senderIsAdmin || isOwner || (botJid && sender === botJid)) {
			console.log(`[antilink] ${sender} admin/owner/bot — diabaikan`)
			return true
		}

		// ── Bot HARUS admin untuk hapus & kick ──
		var botIsAdmin = isBotAdmin
		if (typeof botIsAdmin === 'undefined') {
			var botP = plist.find(p => normalizeJid(p.id) === botJid)
			botIsAdmin = !!(botP && (botP.admin === 'admin' || botP.admin === 'superadmin'))
		}
		if (!botIsAdmin) {
			console.log('[antilink] bot bukan admin — tidak bisa hapus/kick')
			return true
		}

		// ── 1. HAPUS PESAN LINK ──
		var deleted = false
		try {
			await conn.sendMessage(m.chat, {
				delete: m.key
			})
			deleted = true
			console.log('[antilink] hapus link dari', sender)
		} catch (e) {
			console.error('[antilink] gagal hapus:', e && e.message || e)
		}

		// ── 2. KICK PENGIRIM ──
		var kicked = false
		try {
			await conn.groupParticipantsUpdate(m.chat, [kickTarget], 'remove')
			kicked = true
			console.log('[antilink] kick', kickTarget)
		} catch (e) {
			console.error('[antilink] gagal kick:', e && e.message || e)
		}

		// ── 3. NOTIFIKASI (cooldown 10 dtk per pengirim) ──
		var now = Date.now()
		if (!lastNotif.has(sender) || (now - lastNotif.get(sender)) > NOTIF_COOLDOWN) {
			lastNotif.set(sender, now)
			var senderName = m.pushName || 'Kak'
			var groupName = (groupMetadata && groupMetadata.subject) || 'grup ini'
			var notif = `🚫 *LINK GRUP TERDETEKSI* 🚫\n\n` +
				`👤 Pengirim: @${sender.split('@')[0]}\n` +
				`📛 Alasan: Mengirim link grup WhatsApp di *${groupName}*\n` +
				`🗑️ Pesan: ${deleted ? 'Dihapus ✅' : 'Gagal dihapus ❌'}\n` +
				`👢 Kick: ${kicked ? 'Berhasil ✅' : 'Gagal ❌'}\n\n` +
				`_Fitur keamanan oleh Benniismael_`
			try {
				await conn.sendMessage(m.chat, {
					text: notif,
					mentions: [kickTarget]
				})
			} catch (e) {
				console.error('[antilink] gagal kirim notif:', e && e.message || e)
			}
		}

		return true
	} catch (e) {
		// Antilink TIDAK BOLEH membuat bot crash — error apa pun ditelan & dicatat
		console.error('[antilink] error tak terduga:', e)
		return true
	}
}

handler.group = true
module.exports = handler
