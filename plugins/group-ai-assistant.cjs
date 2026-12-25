// ============================================================
//  group-ai-assistant.cjs — Asisten AI untuk Grup (Anti-Spam)
//  - Auto-reply AI saat chat.aiAuto aktif
//  - Command AI: .summary, .ask, .sentiment, .insight, .catchup,
//    .translate, .explain, .aiauto
//  - Jika AI gagal, TIDAK spam ke grup — cukup log ke console
//  - Cooldown global saat AI gagal (2 menit)
//
//  Create By Benniismael
//  https://github.com/botstylee/botstylee
// ============================================================

var handler = m => m
var axios = require('axios')

var FOOTER = '_Group AI Assistant — by Benniismael_'

// ── Konfigurasi ──
var COOLDOWN_MS = 5000
var MAX_HISTORY = 200
var AI_TIMEOUT = 60000
var MAX_RETRIES = 2
var FAIL_COOLDOWN_MS = 2 * 60 * 1000

var AI_ENDPOINTS = [
    {
        name: 'Dola',
        url: 'https://api.omegatech.app/api/ai/Dola',
        method: 'GET',
        params: (text) => ({ action: 'chat', text, newChat: true }),
        extract: (d) => d?.data?.answer || d?.answer || d?.result || d?.response || d?.message || d?.text || ''
    },
    {
        name: 'OVHcloud',
        url: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
        method: 'POST',
        params: (text) => ({
            model: 'Meta-Llama-3_3-70B-Instruct',
            messages: [{ role: 'user', content: text }],
            max_tokens: 500,
            temperature: 0.7
        }),
        extract: (d) => d?.choices?.[0]?.message?.content || ''
    }
]

var NORMAL_SYSTEM = 'Kamu adalah botstylee, asisten grup WhatsApp yang ramah dan membantu. Jawab dengan singkat, jelas, dan sopan. Jika ditanya siapa namamu, jawab "botstylee". Jangan pernah mengaku sebagai AI dari Google atau OpenAI. Gunakan bahasa Indonesia yang natural.'

var lastReply = new Map()
var processing = new Set()
var failedApis = new Map()
var globalFailUntil = 0

setInterval(() => {
    var now = Date.now()
    for (var [chatId, time] of lastReply) if (now - time > 30000) lastReply.delete(chatId)
    for (var [apiName, time] of failedApis) if (now - time > 5 * 60 * 1000) failedApis.delete(apiName)
}, 60000).unref()

// ── Helper ──
function getNumber(jid) {
    if (!jid) return ''
    return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
}

function normalizeJid(jid) {
    if (!jid || typeof jid !== 'string') return ''
    var at = jid.split('@')
    if (at.length < 2) return jid
    return at[0].split(':')[0] + '@' + at[1]
}

function getTimeAgo(ts) {
    var diff = Date.now() - ts
    var s = Math.floor(diff / 1000)
    var m = Math.floor(s / 60)
    var h = Math.floor(m / 60)
    if (h > 0) return `${h} jam lalu`
    if (m > 0) return `${m} menit lalu`
    return `${s} detik lalu`
}

// ── Ambil chat config (LID-safe) ──
function getChatConfig(chatJid) {
    if (!db?.data?.chats) return null
    var chat = db.data.chats[chatJid]
    if (chat) return chat
    // Fallback: coba cari dengan versi PN atau LID
    var norm = normalizeJid(chatJid)
    if (norm !== chatJid) {
        chat = db.data.chats[norm]
        if (chat) return chat
    }
    return null
}

// ── Cek apakah chat aiAuto aktif (LID-safe) ──
function isAiAutoActive(chatJid) {
    var chat = getChatConfig(chatJid)
    return chat?.aiAuto === true
}

// ── Riwayat chat ──
function getHistory(chatId, limit = 50) {
    if (!db.data.chatHistory) db.data.chatHistory = {}
    var hist = db.data.chatHistory[chatId] || []
    return hist.slice(-limit)
}

function saveMessage(m, type = 'text') {
    if (!m.chat || !String(m.chat).endsWith('@g.us')) return
    if (!db.data.chatHistory) db.data.chatHistory = {}
    if (!db.data.chatHistory[m.chat]) db.data.chatHistory[m.chat] = []

    var text = m.text || m.msg?.caption || ''
    if (!text && !m.msg) return

    var entry = {
        sender: m.sender,
        senderNum: getNumber(m.sender),
        senderName: m.pushName || getNumber(m.sender),
        text: text.slice(0, 500),
        timestamp: Date.now(),
        type
    }
    db.data.chatHistory[m.chat].push(entry)

    if (db.data.chatHistory[m.chat].length > MAX_HISTORY) {
        db.data.chatHistory[m.chat] = db.data.chatHistory[m.chat].slice(-MAX_HISTORY)
    }
}

// ── Cek apakah AI sedang cooldown global ──
function isAIFailed() {
    return Date.now() < globalFailUntil
}

function markAIFailed() {
    globalFailUntil = Date.now() + FAIL_COOLDOWN_MS
    console.error('[ai-assistant] AI gagal, cooldown 2 menit')
}

// ── Panggil AI ──
async function askAI(prompt) {
    if (isAIFailed()) return null

    var failed = []
    var apis = [...AI_ENDPOINTS].sort((a, b) => {
        var aFailed = failedApis.get(a.name) || 0
        var bFailed = failedApis.get(b.name) || 0
        return aFailed - bFailed
    })

    for (var api of apis) {
        for (var attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
                var res
                if (api.method === 'POST') {
                    res = await axios.post(api.url, api.params(prompt), {
                        timeout: AI_TIMEOUT,
                        headers: {
                            'Content-Type': 'application/json',
                            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                        }
                    })
                } else {
                    res = await axios.get(api.url, {
                        params: api.params(prompt),
                        timeout: AI_TIMEOUT,
                        headers: { 'User-Agent': 'Mozilla/5.0' }
                    })
                }
                var answer = api.extract(res.data)
                if (answer && answer.trim()) {
                    failedApis.delete(api.name)
                    return answer.trim()
                }
                if (attempt < MAX_RETRIES) await new Promise(r => setTimeout(r, 2000))
            } catch (e) {
                failed.push(`${api.name}: ${e.message}`)
                failedApis.set(api.name, Date.now())
                if (attempt < MAX_RETRIES) await new Promise(r => setTimeout(r, 2000))
            }
        }
    }
    console.error('[ai-assistant] All AI failed:', failed.join('; '))
    markAIFailed()
    return null
}

function formatHistory(history) {
    return history.map((h, i) => {
        var time = new Date(h.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        return `[${time}] ${h.senderName}: ${h.text}`
    }).join('\n')
}

function isCommand(text) {
    if (!text) return false
    if (global.prefix instanceof RegExp) return global.prefix.test(text)
    if (typeof global.prefix === 'string' && global.prefix.length) return text.startsWith(global.prefix)
    return /^[.!#/$%?]/.test(text)
}

// ── Cek apakah m adalah command (pakai flag dari handler) ──
function isCommandMessage(m) {
    if (m.isCommand === true) return true
    if (m.text && isCommand(m.text)) return true
    return false
}

// ── Handler pencatat & auto-reply ──
handler.all = async function(m) {
    try {
        if (m.isBaileys || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return
        if (!m.message) return

        var type = 'text'
        var msg = m.message || {}
        if (msg.imageMessage) type = 'image'
        else if (msg.videoMessage) type = 'video'
        else if (msg.stickerMessage) type = 'sticker'
        else if (msg.audioMessage) type = 'audio'
        else if (msg.documentMessage) type = 'document'

        // Simpan riwayat (semua pesan, termasuk command)
        if (m.text || m.msg?.caption) {
            saveMessage(m, type)
        }

        // Cek AI auto — LID-safe
        if (!isAiAutoActive(m.chat)) return
        if (isAIFailed()) return

        // Jangan auto-reply untuk command
        if (isCommandMessage(m)) return

        // Jangan auto-reply untuk non-text
        if (typeof m.text !== 'string' || !m.text.trim()) return
        if (type !== 'text') return

        // Cek cooldown
        var now = Date.now()
        var last = lastReply.get(m.chat) || 0
        if (now - last < COOLDOWN_MS) return

        // Cek apakah sedang processing
        if (processing.has(m.chat)) return

        processing.add(m.chat)
        try {
            var text = m.text.trim()
            var hist = getHistory(m.chat, 10)
            var historyText = formatHistory(hist)

            var prompt = `${NORMAL_SYSTEM}\n\nRiwayat chat terakhir di grup:\n${historyText}\n\nPesan dari @${getNumber(m.sender)}: ${text}\n\nJawab pesan terakhir ini dengan singkat dan natural, maksimal 2-3 kalimat.`

            // Presence: hanya kirim composing jika AI berhasil
            // (jangan kirim dulu, supaya jika AI gagal tidak ada "lagi ngetik" yang menggantung)
            var reply = await askAI(prompt)
            if (!reply) {
                console.log('[ai-assistant] AI tidak merespons, skip')
                return
            }

            // Kirim presence lalu balasan
            if (typeof this.sendPresenceUpdate === 'function') {
                this.sendPresenceUpdate('composing', m.chat).catch(() => {})
            }

            await this.sendMessage(m.chat, { text: reply }, { quoted: m })
            lastReply.set(m.chat, Date.now())
        } catch (e) {
            console.error('[ai-assistant] all error:', e?.message || e)
        } finally {
            processing.delete(m.chat)
        }
    } catch (e) {
        console.error('[ai-assistant] all outer error:', e?.message || e)
    }
}

// ── Command handler ──
var cmdHandler = async (m, { conn, args, command, isOwner }) => {
    try {
        if (!m.isGroup) return global.dfail('group', m, conn)

        var meta = await conn.groupMetadata(m.chat).catch(() => null)
        var num = getNumber(m.sender)
        var isAdmin = false
        if (meta?.participants) {
            var p = meta.participants.find(x =>
                getNumber(x.id) === num ||
                (x.lid && getNumber(x.lid) === num) ||
                (x.phoneNumber && getNumber(x.phoneNumber) === num)
            )
            isAdmin = p?.admin === 'admin' || p?.admin === 'superadmin'
        }

        // .summary
        if (command === 'summary') {
            if (isAIFailed()) return m.reply('⚠️ AI sedang cooldown 2 menit karena error. Coba lagi nanti.')
            var limit = parseInt(args[0]) || 50
            var hist = getHistory(m.chat, limit)
            if (hist.length < 5) return m.reply('📝 Belum cukup pesan untuk dirangkum. Minimal 5 pesan terakhir.')
            await m.reply('🤖 _Sedang merangkum percakapan..._')
            var prompt = `Berikut adalah ${hist.length} pesan terakhir dari grup WhatsApp "${meta?.subject || 'Grup'}". Tolong buat ringkasan padat dan jelas tentang apa yang sedang dibahas, siapa yang paling aktif, dan poin-poin pentingnya. Gunakan bahasa Indonesia yang natural, maksimal 200 kata. Jangan menyebut dirimu sebagai AI.\n\nRIWAYAT PESAN:\n${formatHistory(hist)}`
            var summary = await askAI(prompt)
            if (!summary) return m.reply('❌ AI gagal merangkum. Coba lagi nanti.')
            return m.reply(`📝 *RINGKASAN PERCAKAPAN* 📝\n━━━━━━━━━━━━━━━━━━\n\n📊 *Pesan dianalisis:* ${hist.length}\n🕐 *Rentang waktu:* ${getTimeAgo(hist[0].timestamp)} — ${getTimeAgo(hist[hist.length - 1].timestamp)}\n\n${summary}\n\n${FOOTER}`)
        }

        // .ask
        if (command === 'ask') {
            if (isAIFailed()) return m.reply('⚠️ AI sedang cooldown 2 menit karena error. Coba lagi nanti.')
            var question = args.join(' ')
            if (!question) return m.reply('❌ Contoh: `.ask siapa yang tadi bahas soal harga?`')
            await m.reply('🤖 _Sedang mencari jawaban..._')
            var hist = getHistory(m.chat, 100)
            var prompt = `Kamu adalah asisten AI yang membantu anggota grup WhatsApp. Berikut adalah riwayat chat terakhir di grup "${meta?.subject || 'Grup'}":\n\n${formatHistory(hist)}\n\nPertanyaan dari @${num}: ${question}\n\nJawab pertanyaan tersebut berdasarkan riwayat chat di atas. Jika informasi tidak ada di riwayat, katakan dengan jujur bahwa kamu tidak menemukannya. Gunakan bahasa Indonesia yang natural, maksimal 150 kata. Jangan menyebut dirimu sebagai AI.`
            var answer = await askAI(prompt)
            if (!answer) return m.reply('❌ AI gagal menjawab. Coba lagi nanti.')
            return m.reply(`🤖 *JAWABAN AI* 🤖\n━━━━━━━━━━━━━━━━━━\n\n❓ *Pertanyaan:* ${question}\n\n💡 *Jawaban:*\n${answer}\n\n${FOOTER}`, null, { mentions: [m.sender] })
        }

        // .sentiment
        if (command === 'sentiment') {
            if (isAIFailed()) return m.reply('⚠️ AI sedang cooldown 2 menit karena error. Coba lagi nanti.')
            var histS = getHistory(m.chat, 50)
            if (histS.length < 5) return m.reply('📊 Belum cukup pesan untuk analisis sentimen.')
            await m.reply('🤖 _Sedang menganalisis sentimen..._')
            var prompt = `Analisis sentimen percakapan berikut dari grup WhatsApp. Tentukan apakah percakapannya dominan positif, negatif, atau netral. Berikan persentase estimasi, dan jelaskan alasannya secara singkat. Gunakan bahasa Indonesia, maksimal 150 kata.\n\nRIWAYAT PESAN:\n${formatHistory(histS)}`
            var sentiment = await askAI(prompt)
            if (!sentiment) return m.reply('❌ AI gagal menganalisis. Coba lagi nanti.')
            return m.reply(`📊 *ANALISIS SENTIMEN* 📊\n━━━━━━━━━━━━━━━━━━\n\n${sentiment}\n\n${FOOTER}`)
        }

        // .insight
        if (command === 'insight') {
            if (isAIFailed()) return m.reply('⚠️ AI sedang cooldown 2 menit karena error. Coba lagi nanti.')
            if (!isAdmin && !isOwner) return global.dfail('admin', m, conn)
            var histI = getHistory(m.chat, 100)
            if (histI.length < 10) return m.reply('📊 Belum cukup data untuk insight. Minimal 10 pesan.')
            await m.reply('🤖 _Sedang menyiapkan insight untuk admin..._')
            var stats = db.data.groupStats?.[m.chat] || {}
            var totalMembers = Object.keys(stats.members || {}).length
            var totalMessages = Object.values(stats.members || {}).reduce((a, b) => a + b.messages, 0)
            var activeToday = Object.values(stats.members || {}).filter(x => Date.now() - x.lastSeen < 86400000).length
            var prompt = `Kamu adalah konsultan manajemen grup WhatsApp. Berdasarkan data berikut, berikan 3-5 insight dan saran yang berguna untuk admin grup "${meta?.subject || 'Grup'}":\n\nDATA GRUP:\n- Total anggota terpantau: ${totalMembers}\n- Total pesan: ${totalMessages}\n- Aktif dalam 24 jam: ${activeToday}\n- Rentang analisis: ${histI.length} pesan terakhir\n\nRIWAYAT PESAN TERBARU:\n${formatHistory(histI)}\n\nBerikan insight dalam bahasa Indonesia yang praktis dan bisa langsung ditindaklanjuti admin. Maksimal 200 kata. Jangan menyebut dirimu sebagai AI.`
            var insight = await askAI(prompt)
            if (!insight) return m.reply('❌ AI gagal membuat insight. Coba lagi nanti.')
            return m.reply(`💡 *INSIGHT UNTUK ADMIN* 💡\n━━━━━━━━━━━━━━━━━━\n\n${insight}\n\n${FOOTER}`)
        }

        // .catchup
        if (command === 'catchup') {
            if (isAIFailed()) return m.reply('⚠️ AI sedang cooldown 2 menit karena error. Coba lagi nanti.')
            var hours = parseInt(args[0]) || 6
            var cutoff = Date.now() - hours * 3600000
            var histC = getHistory(m.chat, 200).filter(h => h.timestamp > cutoff)
            if (histC.length < 5) return m.reply(`📝 Belum cukup pesan dalam ${hours} jam terakhir.`)
            await m.reply(`🤖 _Sedang merangkum ${hours} jam terakhir..._`)
            var prompt = `Berikut adalah ${histC.length} pesan terakhir dalam ${hours} jam terakhir dari grup WhatsApp "${meta?.subject || 'Grup'}". Tolong buat ringkasan yang membantu anggota yang baru online untuk "catch up" dengan percakapan: apa yang dibahas, keputusan penting, siapa yang paling aktif, dan hal-hal yang perlu ditindaklanjuti. Gunakan bahasa Indonesia, maksimal 200 kata. Jangan menyebut dirimu sebagai AI.\n\nRIWAYAT PESAN:\n${formatHistory(histC)}`
            var catchup = await askAI(prompt)
            if (!catchup) return m.reply('❌ AI gagal membuat catchup. Coba lagi nanti.')
            return m.reply(`📬 *CATCH UP ${hours} JAM TERAKHIR* 📬\n━━━━━━━━━━━━━━━━━━\n\n📊 *Pesan:* ${histC.length}\n🕐 *Sejak:* ${getTimeAgo(cutoff)}\n\n${catchup}\n\n${FOOTER}`)
        }

        // .translate
        if (command === 'translate') {
            if (isAIFailed()) return m.reply('⚠️ AI sedang cooldown 2 menit karena error. Coba lagi nanti.')
            var targetLang = (args[0] || 'en').toLowerCase()
            var repliedMsg = m.quoted?.text || ''
            if (!repliedMsg) return m.reply('❌ Reply pesan yang mau diterjemahkan, lalu ketik `.translate <kode bahasa>`.\nContoh: `.translate en` untuk Inggris.')
            var langNames = { en: 'Inggris', id: 'Indonesia', ja: 'Jepang', ko: 'Korea', zh: 'Mandarin', ar: 'Arab', es: 'Spanyol', fr: 'Prancis', de: 'Jerman', ru: 'Rusia', th: 'Thai', vi: 'Vietnam', ms: 'Melayu', hi: 'Hindi', pt: 'Portugis', it: 'Italia' }
            var langName = langNames[targetLang] || targetLang
            await m.reply('🤖 _Sedang menerjemahkan..._')
            var prompt = `Terjemahkan pesan berikut ke bahasa ${langName}. Hanya kembalikan hasil terjemahannya saja, tanpa penjelasan tambahan.\n\nPESAN:\n${repliedMsg}`
            var translated = await askAI(prompt)
            if (!translated) return m.reply('❌ AI gagal menerjemahkan. Coba lagi nanti.')
            return m.reply(`🌐 *TERJEMAHAN* 🌐\n━━━━━━━━━━━━━━━━━━\n\n📝 *Asli:* ${repliedMsg.slice(0, 200)}\n\n🌐 *Terjemahan (${langName}):* ${translated}\n\n${FOOTER}`)
        }

        // .explain
        if (command === 'explain') {
            if (isAIFailed()) return m.reply('⚠️ AI sedang cooldown 2 menit karena error. Coba lagi nanti.')
            var topic = args.join(' ')
            if (!topic) return m.reply('❌ Contoh: `.explain istilah yang tadi dibahas`')
            var histE = getHistory(m.chat, 50)
            var recentText = histE.slice(-5).map(h => `${h.senderName}: ${h.text}`).join('\n')
            await m.reply('🤖 _Sedang menjelaskan..._')
            var prompt = `Kamu adalah asisten AI untuk grup WhatsApp. Berdasarkan percakapan terakhir berikut:\n\n${recentText}\n\nJelaskan dengan bahasa yang mudah dipahami tentang: ${topic}\n\nJika topik tersebut merujuk pada sesuatu yang baru dibahas di grup, gunakan konteks percakapan di atas. Jika tidak, jelaskan secara umum. Maksimal 200 kata, bahasa Indonesia. Jangan menyebut dirimu sebagai AI.`
            var explanation = await askAI(prompt)
            if (!explanation) return m.reply('❌ AI gagal menjelaskan. Coba lagi nanti.')
            return m.reply(`📚 *PENJELASAN* 📚\n━━━━━━━━━━━━━━━━━━\n\n❓ *Topik:* ${topic}\n\n${explanation}\n\n${FOOTER}`)
        }

        // .aiauto (info)
        if (command === 'aiauto') {
            var chat = getChatConfig(m.chat) || {}
            return m.reply(
                `🤖 *AI AUTO-REPLY* 🤖\n` +
                `━━━━━━━━━━━━━━━━━━\n\n` +
                `Status: *${chat.aiAuto ? '✅ AKTIF' : '❌ NONAKTIF'}*\n` +
                `AI Cooldown: *${isAIFailed() ? '⚠️ YA (2 menit)' : '✅ TIDAK'}*\n\n` +
                `*Cara mengaktifkan:*\n` +
                `• \`.enable aiauto\` — aktifkan\n` +
                `• \`.disable aiauto\` — matikan\n\n` +
                `_Saat aktif, AI akan merespons setiap pesan teks di grup (dengan cooldown 5 detik)._\n` +
                `_Jika AI gagal, bot akan diam 2 menit sebelum mencoba lagi._`
            )
        }

        // Default
        return m.reply(
            `🤖 *GROUP AI ASSISTANT* 🤖\n` +
            `━━━━━━━━━━━━━━━━━━\n\n` +
            `Asisten AI yang bisa membaca konteks grup.\n\n` +
            `*Command:*\n` +
            `• \`.summary [N]\` — rangkum N pesan terakhir\n` +
            `• \`.ask <pertanyaan>\` — tanya tentang isi grup\n` +
            `• \`.sentiment\` — analisis sentimen percakapan\n` +
            `• \`.insight\` — insight & saran untuk admin\n` +
            `• \`.catchup [jam]\` — rangkum yang terlewat\n` +
            `• \`.translate <lang>\` — terjemahkan pesan (reply)\n` +
            `• \`.explain <topik>\` — jelaskan istilah/konteks\n` +
            `• \`.aiauto\` — info auto-reply\n\n` +
            `*Aktivasi Auto-Reply:*\n` +
            `• \`.enable aiauto\` — AI merespons semua pesan\n` +
            `• \`.disable aiauto\` — matikan auto-reply\n\n` +
            FOOTER
        )
    } catch (e) {
        console.error('[ai-assistant] cmd error:', e?.message || e)
        return m.reply('❌ Terjadi error saat memproses command. Coba lagi nanti.')
    }
}

handler.command = /^(summary|ask|sentiment|insight|catchup|translate|explain|aiauto)$/i
handler.tags = ['group']
handler.help = ['summary', 'ask', 'sentiment', 'insight', 'catchup', 'translate', 'explain', 'aiauto']
handler.group = true
handler.call = cmdHandler

module.exports = handler
