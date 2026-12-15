// ============================================================
//  group-welcome-intro.cjs — Penyambutan massal setelah intro
//  Diaktifkan via .enable welcomeintro (flag chat.welcomeIntro)
//  Menunggu semua member baru selesai intro, lalu mengirim
//  satu pesan sambutan yang meriah dan panjang, dengan
//  me-reply ke salah satu pesan intro sebagai konteks.
// ============================================================

var handler = m => m

// ── Konfigurasi ──
var CONFIG = {
    introTimeout: 30 * 1000,
    maxBatchSize: 50,
    minIntroLength: 15
}

var introQueue = new Map()
var introTimer = new Map()

var FOOTER = '_Sistem Penyambutan Otomatis — by Benniismael_'

function getNumber(jid) {
    if (!jid) return ''
    return String(jid).split('@')[0].split(':')[0].replace(/\D/g, '')
}

// ✅ Normalisasi JID — cegah error jidDecode
function normalizeJid(target) {
    if (!target || typeof target !== 'string') return target
    if (target.includes(':') && target.includes('@')) {
        var parts = target.split('@')
        target = parts[0].split(':')[0] + '@' + parts[1]
    }
    if (target.includes('@')) return target
    var digits = target.replace(/\D/g, '')
    if (digits.length < 5) return target
    return digits + '@s.whatsapp.net'
}

function isIntroMessage(text) {
    if (!text || text.length < CONFIG.minIntroLength) return false
    var lower = text.toLowerCase()

    var patterns = [
        /\b(nama|namaku|namaku adalah|nama aku|nama saya|perkenalkan|perkenalkan nama|panggil saya|boleh panggil)\b/i,
        /\b(umur|usia|umurku|umur saya|umur aku)\s*[:=]?\s*\d+/i,
        /\b(asal|alamat|domisili|tinggal)\s*[:=]?\s*\w+/i,
        /\b(hobi|hobby|suka|kesukaan)\s*[:=]?\s*\w+/i,
        /\b(sekolah|kampus|kerja|pekerjaan|profesi)\s*[:=]?\s*\w+/i
    ]

    var matchCount = 0
    for (var p of patterns) {
        if (p.test(lower)) matchCount++
    }

    if (matchCount >= 2) return true
    if (/\b(perkenalkan|nama saya|nama aku|salam kenal)\b/i.test(lower) && text.length >= 30) return true

    return false
}

async function sendWelcomeBatch(conn, chatId, entries) {
    try {
        var targetChat = normalizeJid(chatId)
        var meta = await conn.groupMetadata(targetChat).catch(() => null)
        var groupName = meta?.subject || 'grup ini'

        var memberNames = []
        for (var entry of entries) {
            var jid = entry.jid
            var name = null
            try { name = await conn.getName(jid) } catch (e) {}
            if (!name || name === getNumber(jid)) {
                var p = meta?.participants?.find(x =>
                    getNumber(x.id) === getNumber(jid) ||
                    (x.lid && getNumber(x.lid) === getNumber(jid))
                )
                name = p?.notify || p?.name || getNumber(jid)
            }
            memberNames.push({
                jid: jid,
                name: name || getNumber(jid),
                num: getNumber(jid)
            })
        }

        var mentions = memberNames.map(m => m.jid)

        var memberList = memberNames.map((m, i) => {
            var medal = i === 0 ? '🌸' : i === 1 ? '🌺' : i === 2 ? '🌷' : '🌼'
            return `${medal} @${m.num} — *${m.name}*`
        }).join('\n')

        var totalNew = memberNames.length
        var openingLine = totalNew === 1
            ? `Selamat datang di keluarga baru kami!`
            : `Selamat datang, ${totalNew} anggota baru sekaligus!`

        var welcomeText = `🎉 *SELAMAT DATANG DI ${groupName.toUpperCase()}* 🎉

${openingLine} 🤗

${memberList}

━━━━━━━━━━━━━━━━━━

Halo, teman-teman baru! 👋

Kami sangat senang akhirnya kalian bergabung di ${groupName}. Grup ini bukan sekadar kumpulan nama dan nomor — ini adalah rumah kedua, tempat kita berbagi cerita, tawa, ilmu, dan semangat.

Perkenalan kalian sudah kami baca dengan penuh perhatian. Terima kasih sudah meluangkan waktu untuk memperkenalkan diri. Itu menunjukkan kalian adalah orang-orang yang hangat dan terbuka. Dan kami sangat menghargai itu. 🙏

Mungkin sebagian dari kalian masih merasa asing, canggung, atau malu-malu untuk memulai percakapan. Itu wajar. Tapi percayalah, di sini tidak ada yang perlu ditakuti. Semua anggota adalah orang-orang baik yang siap menyambut kalian dengan tangan terbuka.

Jangan ragu untuk:
• 💬 Menyapa dan menyapa duluan — siapa pun akan senang disapa
• ❓ Bertanya apa pun — tidak ada pertanyaan yang bodoh di sini
• 🎯 Ikut serta dalam diskusi dan kegiatan grup
• 🤝 Mengenal satu sama lain — siapa tahu jodoh atau sahabat
• 🌟 Menunjukkan bakat dan keunikan kalian masing-masing

Semoga kalian merasa betah, nyaman, dan diterima di sini. Semoga kalian menemukan teman baru, ilmu baru, dan pengalaman baru yang berharga. Semoga setiap percakapan di grup ini membawa manfaat dan kebahagiaan.

Kami percaya, dengan hadirnya kalian, grup ini akan semakin semarak, semakin hangat, dan semakin berwarna.

Sekali lagi, selamat datang! Selamat bergabung! Selamat menjadi bagian dari keluarga besar ${groupName}.

Salam hangat dan penuh kasih,
*Admin & Seluruh Anggota ${groupName}* 💚

${FOOTER}`

        var quotedMsg = null
        var lastEntry = entries[entries.length - 1]
        if (lastEntry && lastEntry.message) {
            quotedMsg = lastEntry.message
        }

        await conn.sendMessage(targetChat, {
            text: welcomeText,
            mentions: mentions
        }, quotedMsg ? { quoted: quotedMsg } : {})

        console.log(`[welcome-intro] ✅ Sambutan dikirim untuk ${totalNew} member baru di ${targetChat}`)
    } catch (e) {
        console.error('[welcome-intro] Gagal kirim sambutan:', e?.message || e)
    }
}

async function processIntroQueue(conn, chatId) {
    var membersMap = introQueue.get(chatId)
    if (!membersMap || !membersMap.size) return

    var entries = Array.from(membersMap.values()).slice(0, CONFIG.maxBatchSize)
    introQueue.delete(chatId)

    await sendWelcomeBatch(conn, chatId, entries)
}

handler.all = async function(m) {
    try {
        if (m.isBaileys || !m.message || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return
        if (!m.text || typeof m.text !== 'string') return

        var chat = db.data.chats?.[m.chat] || {}
        if (chat.welcomeIntro !== true && chat.welcomeIntro !== 'true') return
        if (chat.isBanned) return

        if (m.isCommand) return
        if (/^[.!#/$%?]/.test(m.text.trim())) return

        if (!isIntroMessage(m.text)) return

        if (!introQueue.has(m.chat)) introQueue.set(m.chat, new Map())
        introQueue.get(m.chat).set(m.sender, {
            jid: m.sender,
            message: m
        })

        console.log(`[welcome-intro] 📝 Intro terdeteksi dari ${getNumber(m.sender)} di ${m.chat}`)

        if (introTimer.has(m.chat)) {
            clearTimeout(introTimer.get(m.chat))
        }

        var chatData = db.data.chats?.[m.chat] || {}
        var timeout = chatData.welcomeIntroTimeout || CONFIG.introTimeout

        introTimer.set(m.chat, setTimeout(async () => {
            introTimer.delete(m.chat)
            var members = introQueue.get(m.chat)
            if (!members || !members.size) return
            console.log(`[welcome-intro] ⏰ Timer habis, memproses ${members.size} member di ${m.chat}`)
            await processIntroQueue(this, m.chat)
        }, timeout))

    } catch (e) {
        console.error('[welcome-intro] Error:', e?.message || e)
    }
}

var cmdHandler = async (m, { conn, args, command, usedPrefix }) => {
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
    if (!isAdmin) return global.dfail('admin', m, conn)

    var chat = db.data.chats?.[m.chat] || {}
    var sub = (args[0] || '').toLowerCase()

    if (sub === 'timeout') {
        var sec = parseInt(args[1])
        if (!sec || sec < 5 || sec > 300) return m.reply('❌ Timeout harus antara 5-300 detik.\nContoh: `.welcomeintro timeout 60`')
        if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
        db.data.chats[m.chat].welcomeIntroTimeout = sec * 1000
        return m.reply(`✅ Timeout diubah menjadi *${sec} detik* untuk grup ini.`)
    }

    return m.reply(
        `👋 *PENYAMBUTAN INTRO*\n` +
        `━━━━━━━━━━━━━━━━━━\n\n` +
        `Status: *${chat.welcomeIntro ? '✅ AKTIF' : '❌ NONAKTIF'}*\n` +
        `Timeout: *${(chat.welcomeIntroTimeout || CONFIG.introTimeout) / 1000} detik*\n\n` +
        `*Aktivasi:*\n` +
        `• \`${usedPrefix}enable welcomeintro\` — aktifkan\n` +
        `• \`${usedPrefix}disable welcomeintro\` — matikan\n\n` +
        `*Opsional:*\n` +
        `• \`${usedPrefix}welcomeintro timeout <detik>\` — ubah timeout\n\n` +
        FOOTER
    )
}

handler.command = /^(welcomeintro|welcome-intro)$/i
handler.tags = ['group']
handler.help = ['welcomeintro']
handler.group = true
handler.call = cmdHandler

module.exports = handler
