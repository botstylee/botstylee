var handler = m => m

// === KONFIGURASI ===
var CONFIG = {
	maxTextLength: 2000,
	maxMentions: 20,
	maxNestedDepth: 6,
	maxNullBytes: 2,
	burstWindowMs: 10000,
	burstThreshold: 3,
	autoKick: true,
	autoBlock: false,          // FIX: default false, terlalu agresif kalau true
	revokeForEveryone: true,
	notifyOwner: true,
	dropRequestId: true
}

var burstMap = new Map()

setInterval(() => {
	var now = Date.now()
	for (var [k, v] of burstMap) {
		if (now - v.first > CONFIG.burstWindowMs * 3) burstMap.delete(k)
	}
}, 60000).unref()

// === DETEKSI STRUKTURAL ===
function analyzePayload(m) {
	var msg = m.message
	if (!msg) return null

	// FIX: requestId di 7.x ada di m.key.requestId atau msg.protocolMessage.requestId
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

async function neutralize(conn, m, det, isBurst) {
	var isGroup = m.chat?.endsWith('@g.us')
	var sender = m.sender
	var level = isBurst ? 'BURST' : det.severity.toUpperCase()

	console.log(`[antivirus] 🚨 ${level} | ${det.reason} | ${sender} | ${m.chat}`)

	// FIX: cek admin/owner dulu, jangan kick/block mereka
	var isSenderAdmin = false
	var meta = null
	if (isGroup) {
		try {
			meta = await conn.groupMetadata(m.chat)
			var p = meta.participants.find(p => p.id === sender)
			isSenderAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
		} catch (e) { return }
	}
	var ownerJid = (global.nomorown || '') + '@s.whatsapp.net'
	var isOwner = sender === ownerJid

	// 1. Hapus pesan (selalu)
	try {
		await conn.sendMessage(m.chat, { delete: m.key })
	} catch (e) { console.error('[antivirus] delete fail:', e.message) }

	// FIX: admin/owner tidak di-kick, tidak di-block
	if (isSenderAdmin || isOwner) {
		console.log(`[antivirus] ⚠️ skip kick/block ${sender} karena admin/owner`)
		return
	}

	// 2. Kick
	if (isGroup && CONFIG.autoKick && sender && !det.spoofed) {
		try {
			var bot = meta.participants.find(p => p.id === (conn.user.jid || conn.user.id))
			var isBotAdmin = bot?.admin === 'admin' || bot?.admin === 'superadmin'
			if (isBotAdmin) {
				await conn.groupParticipantsUpdate(m.chat, [sender], 'remove')
				console.log(`[antivirus] 👢 kick: ${sender}`)
			}
		} catch (e) { console.error('[antivirus] kick fail:', e.message) }
	}

	// FIX: block hanya untuk severity critical + autoBlock aktif + bukan spoofed
	if (CONFIG.autoBlock && det.severity === 'critical' && !m.key.fromMe && sender && !det.spoofed) {
		try {
			await conn.updateBlockStatus(sender, 'block')
			console.log(`[antivirus] 🚫 block: ${sender}`)
		} catch (e) { console.error('[antivirus] block fail:', e.message) }
	}

	// 4. Notif owner
	if (CONFIG.notifyOwner) {
		var owner = global.nomorown || global.owner?.[0]?.[0]
		if (owner) {
			try {
				await conn.sendMessage(owner + '@s.whatsapp.net', {
					text: `🛡️ *ANTIVIRUS*\nChat: ${m.chat}\nDari: ${sender}\nAlasan: ${det.reason}\nLevel: ${level}\nTindakan: Hapus + ${CONFIG.autoKick ? 'Kick' : '-'} + ${CONFIG.autoBlock && det.severity === 'critical' ? 'Block' : '-'}`
				})
			} catch {}
		}
	}
}

// === HANDLER UTAMA ===
handler.all = async function (m) {
	if (m.key?.fromMe || !m.message) return

	var det = analyzePayload(m)
	if (!det) return

	var isBurst = checkBurst(m.sender)
	await neutralize(this, m, det, isBurst)
}

module.exports = handler
