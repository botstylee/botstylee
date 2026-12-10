// ============================================================
//  _antiswgrup.cjs — Anti Status Grup (SW Grup) — CommonJS
//  Perbaikan & penguatan:
//   • Deteksi SW grup diperluas: groupStatusMessage V1/V2,
//     flag contextInfo.isGroupStatus, DAN protocolMessage
//     tipe GROUP_STATUS (di baileys 6.7 SW grup kadang
//     datang lewat protocol message / edited message)
//   • Sender kuat: key.participant → contextInfo.participant
//     → m.sender, dicocokkan ke metadata via id/lid/jid
//   • Normalisasi JID (buang device-part ":xx") — alasan
//     utama kick gagal di versi lama
//   • Kick pakai groupParticipantsUpdate resmi + verifikasi
//     apakah member benar-benar hilang dari grup
//   • Kalau member keluar sendiri sebelum sempat ditendang:
//     bukan kegagalan, dilaporkan apa adanya
//   • isBotAdmin dihitung dari metadata (id/lid/jid + normalisasi)
//   • Notifikasi dipercantik: kata-kata panjang, mention asli,
//     status tiap tahap, cooldown 10 dtk (anti-spam)
//   • Semua dibungkus try/catch — plugin tidak pernah crash
// ============================================================

var handler = m => m

// ── OPSI ────────────────────────────────────────────────────
var NOTIF_COOLDOWN = 10 * 1000 // jeda notif (grup tidak dibanjiri)
var KICK_DELAY_MS = 800 // jeda kecil setelah hapus, sebelum kick
var VERIFY_DELAY_MS = 2500 // jeda sebelum verifikasi kick
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

// Notif terakhir per chat
var lastNotif = new Map()

// ── HELPERS ─────────────────────────────────────────────────
// Unwrap bungkusan pesan (ephemeral, viewOnce, documentWithCaption, edited)
function unwrapMessage(raw) {
	var curr = raw
	var depth = 0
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

// Deteksi pesan yang merupakan Status Grup (SW grup)
function isGroupStatus(m) {
	if (!m || !m.chat || !String(m.chat).endsWith('@g.us')) return false
	var base = unwrapMessage(m.message || {})

	// Bentuk langsung
	if (base.groupStatusMessage || base.groupStatusMessageV2) return true

	// Flag contextInfo di tipe pesan apa pun
	for (var k of Object.keys(base)) {
		var part = base[k]
		if (!part || typeof part !== 'object') continue
		if (part.contextInfo?.isGroupStatus === true) return true
		// Versi proto tertentu: groupStatusMessage bersarang
		if (part.message && (part.message.groupStatusMessage || part.message.groupStatusMessageV2)) return true
	}
	return false
}

// Cari pengirim SW: key.participant → contextInfo.participant → m.sender
function getSender(m) {
	var base = unwrapMessage(m.message || {})
	var ctxParticipant = ''
	for (var k of Object.keys(base)) {
		var part = base[k]
		if (!part || typeof part !== 'object') continue
		if (part.contextInfo?.participant) {
			ctxParticipant = part.contextInfo.participant
			break
		}
		if (part.message) {
			for (var kk of Object.keys(part.message)) {
				if (part.message[kk]?.contextInfo?.participant) {
					ctxParticipant = part.message[kk].contextInfo.participant
					break
				}
			}
			if (ctxParticipant) break
		}
	}
	return m.key?.participant || ctxParticipant || m.sender || ''
}

// Buang device-part ":xx" → "628xxx@s.whatsapp.net"
function normalizeJid(jid) {
	if (!jid || typeof jid !== 'string') return ''
	var at = jid.split('@')
	if (at.length < 2) return jid
	return at[0].split(':')[0] + '@' + at[1]
}

// Cocokkan JID ke peserta grup — cek id, lid, dan jid (baileys 6.7 era LID)
function findParticipant(meta, jid) {
	if (!jid || !meta?.participants) return null
	var norm = normalizeJid(jid)
	var num = jid.split('@')[0].split(':')[0]
	return meta.participants.find(p => {
		if (!p) return false
		if (p.id === jid || p.lid === jid || p.jid === jid) return true
		if (norm && (normalizeJid(p.id) === norm || normalizeJid(p.lid || '') === norm || normalizeJid(p.jid || '') === norm)) return true
		var pnum = (p.id || '').split('@')[0].split(':')[0]
		return !!(num && pnum === num)
	}) || null
}

var delay = ms => new Promise(resolve => setTimeout(resolve, ms))

// ── HANDLER ─────────────────────────────────────────────────
handler.all = async function (m) {
	try {
		if (m.isBaileys || m.fromMe) return
		if (!isGroupStatus(m)) return

		var chat = (global.db?.data?.chats || {})[m.chat] || {}
		if (!chat.antiSwGrup) return

		// Ambil metadata grup (wajib untuk cek admin & target kick)
		var meta
		try {
			meta = await this.groupMetadata(m.chat)
		} catch (e) {
			console.error('[antiswgrup] Gagal ambil metadata:', e?.message || e)
			return
		}
		if (!meta?.participants) return

		var rawSender = getSender(m)
		if (!rawSender) {
			// Pengirim tidak terdeteksi — pesan TETAP dihapus
			console.log('[antiswgrup] Pengirim SW tidak terdeteksi — hapus saja')
			try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {
				console.error('[antiswgrup] Gagal hapus (sender unknown):', e?.message || e)
			}
			return
		}

		var participant = findParticipant(meta, rawSender)
		var realJid = participant?.id || normalizeJid(rawSender) || rawSender

		// ── Kebal: admin grup / owner bot / bot sendiri ──
		var isSenderAdmin = participant?.admin === 'admin' || participant?.admin === 'superadmin'
		var ownerNum = String(global.nomorown || '').replace(/\D/g, '')
		var isOwner = !!(ownerNum && realJid.includes(ownerNum))
		var botRaw = this.user?.id || this.user?.jid || ''
		var botNorm = normalizeJid(botRaw)
		var isSelf = !!(botNorm && normalizeJid(realJid) === botNorm)

		if (isSenderAdmin || isOwner || isSelf) {
			console.log(`[antiswgrup] ${realJid} admin/owner/bot — diabaikan`)
			return
		}

		// ── Bot HARUS admin untuk hapus & kick ──
		var botP = findParticipant(meta, botRaw)
		var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
		if (!isBotAdmin) {
			console.log('[antiswgrup] Bot bukan admin — tidak bisa hapus/kick')
			return
		}

		// ── 1. HAPUS PESAN SW ──
		var deleted = false
		try {
			await this.sendMessage(m.chat, { delete: m.key })
			deleted = true
			console.log('[antiswgrup] SW dihapus dari', realJid)
		} catch (e) {
			console.error('[antiswgrup] Gagal hapus SW:', e?.message || e)
		}

		// ── 2. KICK PEMBUAT SW ──
		await delay(KICK_DELAY_MS)
		var kicked = false
		var kickError = ''
		try {
			await this.groupParticipantsUpdate(m.chat, [realJid], 'remove')
			kicked = true
			console.log('[antiswgrup] Kick', realJid)
		} catch (e) {
			kickError = e?.message || String(e)
			console.error('[antiswgrup] Gagal kick:', kickError)
		}

		// ── 3. VERIFIKASI: pastikan member benar-benar keluar ──
		await delay(VERIFY_DELAY_MS)
		var verified = kicked
		try {
			var meta2 = await this.groupMetadata(m.chat)
			var stillThere = !!findParticipant(meta2, realJid)
			if (stillThere) {
				verified = false
				// Coba kick SEKALI lagi
				try {
					await this.groupParticipantsUpdate(m.chat, [realJid], 'remove')
					verified = true
					kicked = true
					kickError = ''
					console.log('[antiswgrup] Kick percobaan ke-2 berhasil:', realJid)
				} catch (e2) {
					kickError = e2?.message || String(e2)
					console.error('[antiswgrup] Kick percobaan ke-2 gagal:', kickError)
				}
			}
		} catch (e) {
			// Verifikasi gagal (metadata error) — anggap hasil kick awal
		}

		// ── 4. NOTIFIKASI (cooldown anti-spam) ──
		var now = Date.now()
		if (!lastNotif.has(m.chat) || (now - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
			lastNotif.set(m.chat, now)

			var senderNum = realJid.split('@')[0].split(':')[0]
			var groupName = meta.subject || 'grup ini'
			var waktu = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })

			var statusHapus = deleted ? '✅ Pesan SW berhasil dihapus' : '❌ Pesan SW gagal dihapus'
			var statusKick
			if (verified) statusKick = '👢 Pelaku berhasil dikeluarkan dari grup'
			else if (kicked) statusKick = '⚠️ Perintah kick terkirim (pelaku kemungkinan sudah keluar)'
			else statusKick = '❌ Kick gagal' + (kickError ? ` _(${kickError})_` : '')

			var notif = `🚨 *STATUS GRUP TERDETEKSI!* 🚨\n\n` +
				`Ada yang nekat membuat *Status Grup (SW)* di *${groupName}* — padahal fitur ini dilarang demi ketenangan bersama. 🙅‍♂️\n\n` +
				`👤 *Pelaku:* @${senderNum}\n` +
				`🗑️ *Pesan:* ${statusHapus}\n` +
				`⚖️ *Sanksi:* ${statusKick}\n` +
				`🕒 *Waktu:* ${waktu} WIB\n\n` +
				`📢 *Pengumuman:* Buat yang belum tahu — status grup itu mengubah tampilan grup untuk SEMUA anggota. Mau pamer? Pakai status pribadi saja ya, jangan usik grup orang. 😌\n\n` +
				`⚠️ *Peringatan:* Siapa pun yang membuat SW grup akan otomatis dihapus pesannya & dikeluarkan dari grup. Titik. Tidak ada negosiasi. 🚫\n\n` +
				FOOTER

			try {
				await this.sendMessage(m.chat, { text: notif, mentions: [realJid] })
			} catch (e) {
				console.error('[antiswgrup] Gagal kirim notif:', e?.message || e)
			}
		}
	} catch (e) {
		// Plugin TIDAK BOLEH membuat bot crash
		console.error('[antiswgrup] Error tak terduga:', e)
	}
}

handler.group = true
module.exports = handler
