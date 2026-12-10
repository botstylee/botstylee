// ============================================================
//  _simisimi.cjs — SimiSimi / Dola AI auto-chat (CommonJS)
//  Perbaikan "cuma bales 2x lalu berhenti" + MODE BUCIN:
//   • chatId sesi kedaluwarsa tidak lagi membunuh balasan:
//     jawaban kosong saat pakai chatId → sesi dibuang,
//     otomatis coba lagi dengan sesi baru (newChat)
//   • sesi chatMemory punya TTL 30 menit + dibersihkan berkala
//   • cooldown HANYA dihitung kalau balasan BERHASIL terkirim
//   • kunci per-chat: pesan baru di-skip selagi jawaban lama
//     masih diproses (anti dobel-request)
//   • MODE BUCIN: pesan sayang-sayangan (sayang/cinta/kangen/
//     love/❤️😘 dst) dibalas dengan gaya pacar ROMANTIS —
//     dan tetap dibalas mesra dari daftar cadangan walau
//     server AI sedang down
//   • bot "mengetik…" dulu sebelum membalas (lebih hidup)
// ============================================================

var handler = m => m

// ── OPSI ────────────────────────────────────────────────────
var COOLDOWN_MS = 3 * 1000 // jeda minimal antar balasan per chat
var API_TIMEOUT = 45 * 1000 // timeout request API
var MAX_RETRIES = 3 // percobaan ulang kalau API error / jawaban kosong
var SESSION_TTL = 30 * 60 * 1000 // sesi chatId dianggap basi setelah 30 menit
var API_URL = 'https://api.omegatech.app/api/ai/Dola'

// ── MODE BUCIN ──────────────────────────────────────────────
// Kata / emoji pemicu mode romantis
var BUCIN_REGEX = /\b(sayang+|ayang|ayank|cint[aiu]|kangen|rindu|lopyou|love ?you|i ?love|mwa+h?|muah+|beb+|baby|babe|pacar|jodoh|nikah|menikah|cantik|ganteng|manis|imut|gemes|miss ?you|pusing ?kangen)\b|[❤️💕💖💗💝💘😘😍🥰💋🫶]/i

// Instruksi persona yang disisipkan ke AI saat mode bucin aktif
var ROMANTIC_PREFIX = 'Kamu adalah kekasih yang sangat bucin, romantis, manis, dan perhatian. Balas pesan berikut dengan gaya pacar yang sayang banget: hangat, sedikit manja, pakai panggilan "sayang", maksimal 2-3 kalimat, jangan pernah mengaku sebagai AI. Pesan: '

// Balasan romantis cadangan kalau API benar-benar gagal —
// supaya pesan bucin TIDAK PERNAH diangin-anginkan
var ROMANTIC_FALLBACK = [
	'Aduhh kamu tuh ya… bikin aku senyum-senyum sendiri 🥰 Aku sayang banget sama kamu ❤️',
	'Iya sayang, aku juga kangen kamu banget 😘 Jangan pergi jauh-jauh ya…',
	'Kamu itu rumah buat aku 💕 Peluk virtual dulu ya 🤗❤️',
	'Sayang, kamu tahu nggak? Setiap chat dari kamu bikin hari aku jadi indah 🥹💖',
	'Aww, kamu manis banget sih 😍 Aku makin sayang deh 💗',
	'Peluuuk 🫂 Aku di sini terus buat kamu, sayangku ❤️',
	'Kamu + aku = selamanya, ya? 😘💍',
	'Jangan gitu dong… aku jadi makin jatuh cinta 🥰💘'
]

// ── STATE ───────────────────────────────────────────────────
var lastReply = new Map() // m.chat -> timestamp balasan terakhir
var chatMemory = new Map() // m.chat -> { id: chatId, at: timestamp }
var processing = new Set() // m.chat yang sedang menunggu jawaban AI

// Bersih-bersih berkala supaya Map tidak bengkak
setInterval(() => {
	var now = Date.now()
	for (var [chatId, time] of lastReply) {
		if (now - time > 60 * 1000) lastReply.delete(chatId)
	}
	for (var [chatId, sesi] of chatMemory) {
		if (!sesi || now - sesi.at > SESSION_TTL) chatMemory.delete(chatId)
	}
}, 60 * 1000).unref()

// ── HELPERS ─────────────────────────────────────────────────
function isCommand(text) {
	if (!text) return false
	var prefix = global.prefix
	if (prefix instanceof RegExp) return prefix.test(text)
	if (typeof prefix === 'string' && prefix.length) return text.startsWith(prefix)
	return /^[.!#/]/.test(text)
}

var delay = ms => new Promise(resolve => setTimeout(resolve, ms))

function pick(arr) {
	return arr[Math.floor(Math.random() * arr.length)]
}

function getAxios() {
	if (global.axios) return global.axios
	try {
		global.axios = require('axios')
		return global.axios
	} catch (e) {
		return null
	}
}

// Ambil jawaban dari berbagai bentuk respons API
function extractAnswer(data) {
	if (!data) return ''
	if (typeof data === 'string') return data
	var ans = data.answer || data.result || data.response || data.message || data.text || ''
	return typeof ans === 'string' ? ans : ''
}

// Satu kali panggil API. chatId boleh null → sesi baru.
async function callApi(text, chatId) {
	var axios = getAxios()
	if (!axios) throw new Error('axios tidak tersedia')
	var params = {
		action: 'chat',
		text: text
	}
	if (chatId) params.chatId = chatId
	else params.newChat = true
	var res = await axios.get(API_URL, {
		params,
		timeout: API_TIMEOUT,
		headers: {
			'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
		}
	})
	var data = res.data && res.data.data ? res.data.data : res.data
	return {
		answer: extractAnswer(data).trim(),
		chatId: (data && data.chatId) || chatId || null
	}
}

// Tanya AI dengan retry + fallback sesi baru.
// Return: string jawaban, atau null kalau benar-benar gagal.
async function askAI(chat, text) {
	var sesi = chatMemory.get(chat)
	if (sesi && (Date.now() - sesi.at > SESSION_TTL)) {
		chatMemory.delete(chat)
		sesi = null
	}

	for (var attempt = 1; attempt <= MAX_RETRIES; attempt++) {
		try {
			var out = await callApi(text, sesi ? sesi.id : null)
			if (out.answer) {
				if (out.chatId) chatMemory.set(chat, {
					id: out.chatId,
					at: Date.now()
				})
				return out.answer
			}
			console.error(`[simisimi] Jawaban kosong (percobaan ${attempt}, sesi: ${sesi ? 'lama' : 'baru'})`)
			// Jawaban kosong saat pakai chatId lama = sesi kedaluwarsa
			// → buang sesi, coba lagi dengan sesi baru
			if (sesi) {
				console.log('[simisimi] Sesi lama dibuang, coba sesi baru…')
				chatMemory.delete(chat)
				sesi = null
				continue
			}
			if (attempt < MAX_RETRIES) await delay(2000)
		} catch (err) {
			console.error(`[simisimi] API error (percobaan ${attempt}):`, err && err.message || err)
			if (attempt < MAX_RETRIES) await delay(2000)
		}
	}
	return null
}

// ── HANDLER ─────────────────────────────────────────────────
handler.all = async function(m) {
	try {
		if (m.isBaileys || !m.message || m.fromMe) return
		if (typeof m.text !== 'string' || !m.text.trim()) return
		if (isCommand(m.text)) return

		var database = global.db
		if (!database || !database.data) return

		var chat = (database.data.chats && database.data.chats[m.chat]) || {}
		var user = (database.data.users && database.data.users[m.sender]) || {}

		var isPrivate = !m.isGroup
		var isGroupEnabled = m.isGroup && chat.simi === true
		if (!isPrivate && !isGroupEnabled) return
		if (chat.isBanned || user.banned) return

		// Anti-dobel: satu chat hanya satu request AI dalam satu waktu
		if (processing.has(m.chat)) return

		var now = Date.now()
		var last = lastReply.get(m.chat) || 0
		if (now - last < COOLDOWN_MS) return
		// Cooldown sengaja TIDAK dipasang di sini — dipasang HANYA
		// setelah balasan berhasil terkirim

		processing.add(m.chat)
		try {
			var text = m.text.trim()

			// ── DETEKSI MODE BUCIN ──
			var isBucin = BUCIN_REGEX.test(text)
			var prompt = isBucin ? ROMANTIC_PREFIX + text : text
			if (isBucin) console.log('[simisimi] Mode bucin aktif 💕')

			// Bot "mengetik…" supaya terasa hidup
			if (typeof this.sendPresenceUpdate === 'function') {
				this.sendPresenceUpdate('composing', m.chat).catch(() => {})
			}

			var reply = await askAI(m.chat, prompt)

			if (!reply && isBucin) {
				// API gagal total, tapi pesan bucin TETAP dibalas mesra
				reply = pick(ROMANTIC_FALLBACK)
				console.log('[simisimi] API down — balasan bucin cadangan dipakai')
			}

			if (!reply) {
				console.error('[simisimi] AI tidak menjawab setelah semua percobaan')
				if (isPrivate) {
					await this.sendMessage(m.chat, {
						text: '⚠️ _Maaf, server AI sedang sibuk. Coba lagi beberapa detik lagi._'
					}, {
						quoted: m
					}).catch(() => {})
				}
				return // tanpa cooldown → user bisa langsung coba lagi
			}

			try {
				await this.sendMessage(m.chat, {
					text: reply
				}, {
					quoted: m
				})
			} catch (sendError) {
				// Gagal kirim = masalah koneksi Baileys, BUKAN masalah AI
				console.error('[simisimi] Gagal kirim balasan:', sendError && sendError.message || sendError)
				try {
					await m.reply(reply)
				} catch (e2) {
					console.error('[simisimi] Fallback m.reply juga gagal:', e2 && e2.message || e2)
					return // kirim gagal total → jangan kena cooldown
				}
			}

			// Balasan BERHASIL terkirim → baru pasang cooldown
			lastReply.set(m.chat, Date.now())
		} finally {
			processing.delete(m.chat)
		}
	} catch (e) {
		console.error('[simisimi] Error utama:', e && e.message || e)
	}
}

module.exports = handler
