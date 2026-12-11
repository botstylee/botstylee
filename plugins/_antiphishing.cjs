var handler = m => m

// ============================================================
//  _antiphishing.cjs — Anti Phishing / Scam Link
//  Diperketat: IP mentah, punycode, shortener, teks scam
//  Sistem peringatan: 3x warn = kick
// ============================================================

var WHITELIST = [
	'google.com', 'youtube.com', 'github.com', 'whatsapp.com',
	'facebook.com', 'instagram.com', 'tiktok.com', 'twitter.com',
	'x.com', 'chat.whatsapp.com', 'wa.me', 'telegra.ph', 'cdn.whatsapp.net',
	'wikipedia.org', 'amazon.com', 'microsoft.com', 'apple.com',
	'netflix.com', 'spotify.com', 'linkedin.com', 'reddit.com'
]

var SHORTENER = /bit\.ly|tinyurl|shorturl|rebrand\.ly|cutt\.ly|s\.id|is\.gd|v\.gd|t\.co|goo\.gl|ow\.ly|buff\.ly|tiny\.cc|shorte\.st|adf\.ly|bc\.vc|soo\.gd|po\.st|lnk\.sk|qr\.ae|sh\.st|viid\.me|ad7\.biz|j\.gs|q\.gs|gestyy\.com|wyms\.com|shink\.me|clk\.sh|cllk\.me|oko\.sh/i

var PHISHING_TEXT = /free\s*gift|hadiah\s*gratis|klaim\s*sekarang|login\s*whatsapp|verifikasi\s*akun|konfirmasi\s*identitas|akun\s*anda\s*diblokir|selamat\s*anda\s*menang|bantu\s*klik\s*link|klik\s*di\s*sini|gratis\s*terbatas|promo\s*terbatas|saldo\s*gratis|pulsa\s*gratis|kuota\s*gratis|vaksin\s*gratis|bpjs\s*gratis|bansos\s*gratis|phishing|scam|penipuan/i

var NOTIF_COOLDOWN = 10 * 1000
var META_CACHE_MS = 15 * 1000
var WARN_MAX = 3
var WARN_TTL = 60 * 60 * 1000
var FOOTER = '_Sistem Keamanan Otomatis — by Benniismael_'

var lastNotif = new Map()
var metaCache = new Map()
var warnMap = new Map() // m.chat:sender -> { count, first }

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

function getWarnLevel(chat, sender) {
	var key = chat + ':' + sender
	var now = Date.now()
	var entry = warnMap.get(key)
	if (!entry || (now - entry.first) > WARN_TTL) entry = { count: 0, first: now }
	return entry
}

function incWarn(chat, sender) {
	var key = chat + ':' + sender
	var now = Date.now()
	var entry = warnMap.get(key)
	if (!entry || (now - entry.first) > WARN_TTL) entry = { count: 0, first: now }
	entry.count++
	warnMap.set(key, entry)
	return entry.count
}

handler.all = async function(m) {
	try {
		if (m.isBaileys || m.fromMe) return
		if (!m.chat || !String(m.chat).endsWith('@g.us')) return

		var db = global.db
		var chat = (db?.data?.chats || {})[m.chat] || {}
		if (!chat.antiPhishing) return

		var meta = await getMeta(this, m.chat)
		if (!meta?.participants) return

		// Guard: enabler harus admin
		if (chat.antiPhishing_enabledBy) {
			var enabler = findParticipant(meta, chat.antiPhishing_enabledBy)
			var enablerIsAdmin = enabler?.admin === 'admin' || enabler?.admin === 'superadmin'
			if (!enablerIsAdmin && !isOwnerJid(m.sender)) {
				chat.antiPhishing = false
				delete chat.antiPhishing_enabledBy
				return
			}
		}

		var sender = m.sender || ''
		var p = findParticipant(meta, sender)
		var isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
		if (isAdmin || isOwnerJid(sender)) return

		var text = m.text || ''
		if (!text) return

		var botRaw = this.user?.id || this.user?.jid || ''
		var botP = findParticipant(meta, botRaw)
		var isBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'

		// ── DETEKSI 1: Teks phishing ──
		if (PHISHING_TEXT.test(text)) {
			try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}
			var kicked1 = false
			if (isBotAdmin) {
				try { await this.groupParticipantsUpdate(m.chat, [sender], 'remove'); kicked1 = true } catch (e) {}
			}
			var now1 = Date.now()
			if (!lastNotif.has(m.chat) || (now1 - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
				lastNotif.set(m.chat, now1)
				var n1 = '🚨 *PHISHING / SCAM TERDETEKSI!* 🚨\n\n' +
					'Awas! Pesan dengan pola penipuan (phishing) terdeteksi di *' + (meta.subject || 'grup ini') + '*. Jangan klik link atau ikuti instruksi di pesan tersebut! 🛡️\n\n' +
					'👤 *Pelaku:* @' + sender.split('@')[0] + '\n' +
					'🗑️ *Pesan:* Dihapus ✅\n' +
					'👢 *Sanksi:* ' + (kicked1 ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n' +
					'🕒 *Waktu:* ' + new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB\n\n' +
					'⚠️ *Peringatan:* Mengirim pesan berpola penipuan, hadiah palsu, atau permintaan verifikasi akun palsu dilarang keras. Pelaku akan langsung dikeluarkan. Waspadai penipuan! 🚫\n\n' +
					FOOTER
				try { await this.sendMessage(m.chat, { text: n1, mentions: [sender] }) } catch (e) {}
			}
			return
		}

		// ── DETEKSI 2: URL mencurigakan ──
		var urlRegex = /https?:\/\/[^\s]+/gi
		var urls = text.match(urlRegex) || []
		for (var i = 0; i < urls.length; i++) {
			var url = urls[i]
			var pathOnly = url.split('?')[0].split('#')[0]
			var domain = pathOnly.replace(/https?:\/\//, '').split('/')[0].toLowerCase()

			var isDanger = false
			var reason = ''

			// IP mentah
			if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(domain)) {
				isDanger = true; reason = 'IP mentah (' + domain + ')'
			}
			// Punycode / homoglyph
			else if (/xn--/.test(domain)) {
				isDanger = true; reason = 'punycode mencurigakan (' + domain + ')'
			}
			// Shortener
			else if (SHORTENER.test(domain)) {
				isDanger = true; reason = 'URL shortener (' + domain + ')'
			}
			// Domain berbau phishing
			else if (/verif|login|auth|account|secure|update|confirm|hadiah|gratis|gift|prize|winner|lucky|claim|bonus/i.test(domain)) {
				var isWhitelisted = WHITELIST.some(function(w) { return domain === w || domain.endsWith('.' + w) })
				if (!isWhitelisted) {
					isDanger = true; reason = 'domain berbau phishing (' + domain + ')'
				}
			}
			// Domain tidak dikenal
			else {
				var isWhitelisted2 = WHITELIST.some(function(w) { return domain === w || domain.endsWith('.' + w) })
				if (!isWhitelisted2) {
					// Sistem peringatan
					var warnCount = incWarn(m.chat, sender)
					try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}

					if (warnCount >= WARN_MAX && isBotAdmin) {
						try { await this.groupParticipantsUpdate(m.chat, [sender], 'remove') } catch (e) {}
						var nKick = '🚨 *LINK MENCURIGAKAN — KICK!* 🚨\n\n' +
							'@' + sender.split('@')[0] + ' telah dikeluarkan dari *' + (meta.subject || 'grup ini') + '* setelah ' + WARN_MAX + 'x peringatan mengirim link tidak dikenal.\n\n' +
							'🔗 *Domain:* ' + domain + '\n' +
							'⚠️ *Total peringatan:* ' + warnCount + 'x\n\n' +
							FOOTER
						try { await this.sendMessage(m.chat, { text: nKick, mentions: [sender] }) } catch (e) {}
						return
					}

					var nowW = Date.now()
					if (!lastNotif.has(m.chat) || (nowW - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
						lastNotif.set(m.chat, nowW)
						// FIX: tambah '+' setelah split('@')[0]
						var nWarn = '⚠️ *LINK MENCURIGAKAN* ⚠️\n\n' +
							'@' + sender.split('@')[0] + ', link yang kamu kirim tidak dikenal dan berpotensi berbahaya.\n\n' +
							'🔗 *Domain:* ' + domain + '\n' +
							'🗑️ *Pesan:* Dihapus ✅\n' +
							'📊 *Peringatan:* ' + warnCount + '/' + WARN_MAX + '\n' +
							'⚠️ *Batas ' + WARN_MAX + 'x peringatan = kick!*\n\n' +
							FOOTER
						try { await this.sendMessage(m.chat, { text: nWarn, mentions: [sender] }) } catch (e) {}
					}
					return
				}
			}

			if (isDanger) {
				try { await this.sendMessage(m.chat, { delete: m.key }) } catch (e) {}
				var kicked2 = false
				if (isBotAdmin) {
					try { await this.groupParticipantsUpdate(m.chat, [sender], 'remove'); kicked2 = true } catch (e) {}
				}
				var now2 = Date.now()
				if (!lastNotif.has(m.chat) || (now2 - lastNotif.get(m.chat)) > NOTIF_COOLDOWN) {
					lastNotif.set(m.chat, now2)
					var n2 = '🚨 *LINK BERBAHAYA TERDETEKSI!* 🚨\n\n' +
						'Awas! Link dengan ' + reason + ' terdeteksi di *' + (meta.subject || 'grup ini') + '*. Jangan klik link tersebut! 🛡️\n\n' +
						'👤 *Pelaku:* @' + sender.split('@')[0] + '\n' +
						'🔗 *Link:* ' + domain + '\n' +
						'🗑️ *Pesan:* Dihapus ✅\n' +
						'👢 *Sanksi:* ' + (kicked2 ? 'Dikeluarkan ✅' : 'Gagal dikeluarkan ❌') + '\n' +
						'🕒 *Waktu:* ' + new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB\n\n' +
						'⚠️ *Peringatan:* Mengirim link dari IP mentah, punycode, shortener, atau domain berbau phishing dilarang keras. Pelaku akan langsung dikeluarkan. Hati-hati terhadap link jebakan! 🚫\n\n' +
						FOOTER
					try { await this.sendMessage(m.chat, { text: n2, mentions: [sender] }) } catch (e) {}
				}
				return
			}
		}
	} catch (e) {
		console.error('[antiphishing] Error:', e?.message || e)
	}
}

handler.group = true
module.exports = handler
