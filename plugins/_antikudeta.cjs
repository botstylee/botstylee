var handler = m => m

// FIX: stub type kudeta — promote (28) & demote (29)
var KUDETA_STUBS = [28, 29]

handler.all = async function (m) {
	if (m.isBaileys || m.fromMe) return
	if (!m.chat?.endsWith('@g.us')) return

	var chat = db.data.chats[m.chat] || {}
	if (!chat.antiKudeta) return

	// FIX: deteksi kudeta lebih lengkap — stub type + pola teks
	var isStubKudeta = KUDETA_STUBS.includes(m.messageStubType)
	var text = (m.text || '').toLowerCase()
	var isTextKudeta = /naikkan admin|jadikan admin|promote|demote|turunkan admin/.test(text) && m.messageStubType

	if (!isStubKudeta && !isTextKudeta) return

	var meta
	try {
		meta = await this.groupMetadata(m.chat)
	} catch (e) { return }

	// Guard: enabler harus admin
	if (chat.antiKudeta_enabledBy) {
		var enabler = meta.participants.find(p => p.id === chat.antiKudeta_enabledBy)
		var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
		var ownerJid0 = (global.nomorown || '') + '@s.whatsapp.net'
		if (!enablerIsAdmin && m.sender !== ownerJid0) {
			chat.antiKudeta = false
			delete chat.antiKudeta_enabledBy
			return
		}
	}

	// FIX: aktor kudeta bisa dari m.sender atau messageStubParameters
	var actor = m.sender
	var stubParams = m.messageStubParameters || []
	var targetJid = stubParams[0] // yang di-promote/demote

	var actorP = meta.participants.find(p => p.id === actor)
	var actorIsAdmin = actorP?.admin === 'admin' || actorP?.admin === 'superadmin'
	var isOwner = meta.owner === actor || meta.subjectOwner === actor
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'

	// FIX: owner & admin kebal (tapi tetap log)
	if (actorIsAdmin || isOwner || actor === ownerJid) {
		console.log(`[antikudeta] ⚠️ Admin/owner ${actor} mencoba ubah admin — skip kick, tapi log`)
		return
	}

	// FIX: bot harus admin
	var bot = meta.participants.find(p => p.id === (this.user.jid || this.user.id))
	var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
	if (!isBotAdmin) {
		console.log('[antikudeta] Bot bukan admin, tidak bisa kick.')
		return
	}

	console.log(`[antikudeta] 🚨 KUDETA oleh ${actor} | target: ${targetJid}`)

	// === 1. KICK PELAKU ===
	var kicked = false
	try {
		await this.groupParticipantsUpdate(m.chat, [actor], 'remove')
		kicked = true
		console.log(`[antikudeta] 👢 Kick pelaku ${actor}`)
	} catch (e) {
		console.error('[antikudeta] ❌ Gagal kick pelaku:', e.message)
	}

	// === 2. PULIHKAN STRUKTUR ADMIN ===
	// Kalau ada yang di-promote tanpa izin, demote balik
	if (targetJid && targetJid !== actor) {
		try {
			var targetP = meta.participants.find(p => p.id === targetJid)
			if (targetP?.admin === 'admin' && !actorIsAdmin) {
				await this.groupParticipantsUpdate(m.chat, [targetJid], 'demote')
				console.log(`[antikudeta] 🔄 Demote balik ${targetJid}`)
			}
		} catch (e) {
			console.error('[antikudeta] ❌ Gagal demote balik:', e.message)
		}
	}

	// === 3. NOTIFIKASI ===
	var notif = `🚨 *KUDETA TERDETEKSI* 🚨\n\n` +
		`👤 Pelaku: @${actor.split('@')[0]}\n` +
		`🎯 Target: ${targetJid ? '@' + targetJid.split('@')[0] : '-'}\n` +
		`⚡ Aksi: ${kicked ? 'Kick ✅' : 'Gagal ❌'}\n\n` +
		`_Mengubah struktur admin tanpa izin dilarang keras._\n\n` +
		`_Fitur keamanan oleh Benniismael_`

	try {
		await this.sendMessage(m.chat, {
			text: notif,
			mentions: [actor, ...(targetJid ? [targetJid] : [])]
		})
	} catch (e) {}
}

module.exports = handler
