var handler = m => m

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

function normalizeText(text) {
    if (!text || typeof text !== 'string') return ''
    var result = ''
    for (var ch of text) {
        var code = ch.codePointAt(0)
        if (code >= 0x1D400 && code <= 0x1D7FF) {
            try {
                var lower = ch.toLowerCase()
                if (lower !== ch && lower.length === 1) {
                    result += lower
                    continue
                }
            } catch (e) {}
            if (code >= 0x1D5A0 && code <= 0x1D5B9) { result += String.fromCharCode(code - 0x1D5A0 + 0x41); continue }
            if (code >= 0x1D5BA && code <= 0x1D5D3) { result += String.fromCharCode(code - 0x1D5BA + 0x61); continue }
            if (code >= 0x1D5D4 && code <= 0x1D5ED) { result += String.fromCharCode(code - 0x1D5D4 + 0x41); continue }
            if (code >= 0x1D5EE && code <= 0x1D607) { result += String.fromCharCode(code - 0x1D5EE + 0x61); continue }
            if (code >= 0x1D608 && code <= 0x1D621) { result += String.fromCharCode(code - 0x1D608 + 0x41); continue }
            if (code >= 0x1D622 && code <= 0x1D63B) { result += String.fromCharCode(code - 0x1D622 + 0x61); continue }
            if (code >= 0x1D63C && code <= 0x1D655) { result += String.fromCharCode(code - 0x1D63C + 0x41); continue }
            if (code >= 0x1D656 && code <= 0x1D66F) { result += String.fromCharCode(code - 0x1D656 + 0x61); continue }
            if (code >= 0x1D400 && code <= 0x1D419) { result += String.fromCharCode(code - 0x1D400 + 0x41); continue }
            if (code >= 0x1D41A && code <= 0x1D433) { result += String.fromCharCode(code - 0x1D41A + 0x61); continue }
            if (code >= 0x1D434 && code <= 0x1D44D) { result += String.fromCharCode(code - 0x1D434 + 0x41); continue }
            if (code >= 0x1D44E && code <= 0x1D467) { result += String.fromCharCode(code - 0x1D44E + 0x61); continue }
            if (code >= 0x1D468 && code <= 0x1D481) { result += String.fromCharCode(code - 0x1D468 + 0x41); continue }
            if (code >= 0x1D482 && code <= 0x1D49B) { result += String.fromCharCode(code - 0x1D482 + 0x61); continue }
            if (code >= 0x1D670 && code <= 0x1D689) { result += String.fromCharCode(code - 0x1D670 + 0x41); continue }
            if (code >= 0x1D68A && code <= 0x1D6A3) { result += String.fromCharCode(code - 0x1D68A + 0x61); continue }
            result += ch
            continue
        }
        if (code >= 0x24B6 && code <= 0x24CF) { result += String.fromCharCode(code - 0x24B6 + 0x41); continue }
        if (code >= 0x24D0 && code <= 0x24E9) { result += String.fromCharCode(code - 0x24D0 + 0x61); continue }
        if (code >= 0xFF01 && code <= 0xFF5E) { result += String.fromCharCode(code - 0xFF01 + 0x21); continue }
        result += ch
    }
    return result
}

function isIntroMessage(text) {
    if (!text || text.length < CONFIG.minIntroLength) return false
    var normalized = normalizeText(text).toLowerCase()
    var patterns = [
        /\b(nama|namaku|nama aku|nama saya|perkenalkan|perkenalkan nama|panggil saya|boleh panggil)\b/i,
        /\b(umur|usia|umurku|umur saya|umur aku)\b/i,
        /\b(asal|alamat|domisili|tinggal)\b/i,
        /\b(hobi|hobby|suka|kesukaan)\b/i,
        /\b(sekolah|kampus|kerja|pekerjaan|profesi)\b/i,
        /\b(name|fullname|nickname)\b/i,
        /\b(age|old|years old)\b/i,
        /\b(address|from|city|country)\b/i,
        /\b(hobby|hobbies)\b/i,
        /\b(school|campus|job|profession)\b/i,
        /\b(card intro|intro|perkenalan|kenalan)\b/i,
        /\b(name|nama|age|umur|class|kelas|gender|jenis kelamin|askot|asal kota|status)\s*=/i
    ]
    var matchCount = 0
    for (var p of patterns) {
        if (p.test(normalized)) matchCount++
    }
    if (matchCount >= 2) return true
    if (/\b(card intro|intro|perkenalkan|nama saya|nama aku|salam kenal|name\s*=)\b/i.test(normalized)) return true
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
                var p = meta?.participants?.find(x => {
                    if (!x) return false
                    return getNumber(x.id) === getNumber(jid) ||
                        (x.lid && getNumber(x.lid) === getNumber(jid)) ||
                        (x.phoneNumber && getNumber(x.phoneNumber) === getNumber(jid))
                })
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

        var isIntro = isIntroMessage(m.text)
        if (!isIntro) return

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
        var p = meta.participants.find(x => {
            if (!x) return false
            return getNumber(x.id) === num ||
                (x.lid && getNumber(x.lid) === num) ||
                (x.phoneNumber && getNumber(x.phoneNumber) === num)
        })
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
