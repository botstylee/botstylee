// ============================================================
//  group-automod.cjs — Rules Engine / Automod Grup
//  Admin bisa membuat aturan otomatis (IF condition THEN action)
//  tanpa mengubah kode. Aturan disimpan di db.data.chats[jid].rules
//
//  Catatan:
//   • Link grup SENDIRI tidak akan dihapus/di-kick (dikecualikan)
//   • Tidak bentrok dengan _antilink.cjs — automod hanya berjalan
//     jika aturan cocok, dan _antilink.cjs hanya berjalan jika
//     chat.antiLink aktif. Keduanya bisa berjalan bersamaan.
// ============================================================

var handler = m => m

var FOOTER = '_AutoMod Rules Engine — by Benniismael_'

// ── Helper ──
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

// ✅ Cari participant di metadata berdasarkan nomor
function findParticipant(meta, jid) {
    if (!jid || !meta?.participants) return null
    var num = getNumber(jid)
    if (!num) return null
    return meta.participants.find(function(p) {
        if (!p) return false
        if (getNumber(p.id) === num) return true
        if (p.lid && getNumber(p.lid) === num) return true
        if (p.phoneNumber && getNumber(p.phoneNumber) === num) return true
        if (p.jid && getNumber(p.jid) === num) return true
        return false
    }) || null
}

function ensureRules(chatId) {
    if (!db.data.chats) db.data.chats = {}
    if (!db.data.chats[chatId]) db.data.chats[chatId] = {}
    if (!db.data.chats[chatId].rules) db.data.chats[chatId].rules = []
    return db.data.chats[chatId].rules
}

function getTimeRange(now = new Date()) {
    return now.getHours() * 60 + now.getMinutes()
}

function parseTime(str) {
    var parts = String(str).split(':')
    if (parts.length !== 2) return null
    var h = parseInt(parts[0]), m = parseInt(parts[1])
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null
    return h * 60 + m
}

// ── Cek apakah semua link di pesan adalah link grup sendiri ──
async function isOwnGroupLinkOnly(conn, chat, text) {
    try {
        var code = await conn.groupInviteCode(chat)
        if (!code) return false
        var linkRegex = /(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([0-9A-Za-z]{10,})/gi
        var found = (text || '').match(linkRegex) || []
        if (!found.length) return false
        return found.every(u => u.includes('/' + code))
    } catch (e) {
        return false
    }
}

// ── Kondisi (IF) ──
var CONDITIONS = {
    contains: {
        desc: 'Pesan mengandung kata tertentu',
        check: (m, param) => (m.text || '').toLowerCase().includes(String(param).toLowerCase())
    },
    notcontains: {
        desc: 'Pesan tidak mengandung kata tertentu',
        check: (m, param) => !(m.text || '').toLowerCase().includes(String(param).toLowerCase())
    },
    regex: {
        desc: 'Pesan cocok dengan pola regex',
        check: (m, param) => {
            try { return new RegExp(param, 'i').test(m.text || '') } catch { return false }
        }
    },
    length_gt: {
        desc: 'Panjang pesan > N karakter',
        check: (m, param) => (m.text || '').length > parseInt(param)
    },
    length_lt: {
        desc: 'Panjang pesan < N karakter',
        check: (m, param) => (m.text || '').length < parseInt(param)
    },
    has_link: {
        desc: 'Pesan mengandung link (http/https)',
        check: (m) => /https?:\/\//i.test(m.text || '')
    },
    has_walink: {
        desc: 'Pesan mengandung link grup WhatsApp LAIN (bukan grup ini)',
        async: true,
        check: async (m, param, ctx) => {
            // Cek apakah ada link grup WhatsApp
            if (!/chat\.whatsapp\.com/i.test(m.text || '')) return false
            // Cek apakah semua link adalah link grup sendiri → jika ya, jangan trigger
            var ownOnly = await isOwnGroupLinkOnly(ctx.conn, m.chat, m.text)
            return !ownOnly
        }
    },
    has_media: {
        desc: 'Pesan mengandung media',
        check: (m) => {
            var msg = m.message || {}
            return !!(msg.imageMessage || msg.videoMessage || msg.stickerMessage || msg.audioMessage || msg.documentMessage)
        }
    },
    from_user: {
        desc: 'Pesan dari user tertentu (nomor)',
        check: (m, param) => getNumber(m.sender) === String(param).replace(/\D/g, '')
    },
    time_between: {
        desc: 'Pesan dikirim antara HH:MM dan HH:MM',
        check: (m, param) => {
            var parts = String(param).split('-')
            if (parts.length !== 2) return false
            var start = parseTime(parts[0].trim())
            var end = parseTime(parts[1].trim())
            if (start === null || end === null) return false
            var now = getTimeRange()
            if (start <= end) return now >= start && now <= end
            return now >= start || now <= end
        }
    },
    mention_admin: {
        desc: 'Pesan me-mention admin grup',
        check: (m) => (m.mentionedJid || []).length > 0
    },
    hidetag: {
        desc: 'Pesan tag semua member tanpa @',
        check: (m) => {
            var mentions = m.mentionedJid || []
            return mentions.length >= 10 && !(m.text || '').includes('@')
        }
    }
}

// ── Aksi (THEN) ──
var ACTIONS = {
    delete: {
        desc: 'Hapus pesan',
        run: async (conn, m) => {
            try { await conn.sendMessage(normalizeJid(m.chat), { delete: m.key }) } catch (e) {}
        }
    },
    kick: {
        desc: 'Keluarkan pengirim dari grup',
        run: async (conn, m) => {
            try {
                var chatId = normalizeJid(m.chat)
                var meta = await conn.groupMetadata(chatId).catch(() => null)
                if (!meta) return
                var senderP = findParticipant(meta, m.sender || m.key?.participant || '')
                var target = senderP?.id || normalizeJid(m.sender)
                if (!target) return
                await conn.groupParticipantsUpdate(chatId, [target], 'remove')
            } catch (e) {
                console.error('[automod] kick error:', e?.message || e)
            }
        }
    },
    warn: {
        desc: 'Kirim peringatan ke pengirim',
        run: async (conn, m, param) => {
            var msg = param || '⚠️ Pesan kamu melanggar aturan grup!'
            try {
                await conn.sendMessage(normalizeJid(m.chat), {
                    text: `@${getNumber(m.sender)}, ${msg}`,
                    mentions: [m.sender]
                })
            } catch (e) {}
        }
    },
    reply: {
        desc: 'Balas dengan pesan tertentu',
        run: async (conn, m, param) => {
            try {
                await conn.sendMessage(normalizeJid(m.chat), {
                    text: param || 'Pesan otomatis'
                }, { quoted: m })
            } catch (e) {}
        }
    },
    react: {
        desc: 'Beri reaksi emoji',
        run: async (conn, m, param) => {
            try {
                await conn.sendMessage(normalizeJid(m.chat), {
                    react: { text: param || '👍', key: m.key }
                })
            } catch (e) {}
        }
    },
    notify_log: {
        desc: 'Kirim log ke grup log',
        run: async (conn, m, param) => {
            var botJid = conn.user?.id || conn.user?.jid
            var logGroup = db.data.settings?.[botJid]?.logGroup
            if (!logGroup) return
            try {
                await conn.sendMessage(normalizeJid(logGroup), {
                    text: `📋 *AUTOMOD LOG*\n\nGrup: ${m.chat}\nPelaku: @${getNumber(m.sender)}\nAksi: ${param || 'pelanggaran'}\n\n${FOOTER}`,
                    mentions: [m.sender]
                })
            } catch (e) {}
        }
    }
}

// ── Evaluasi aturan ──
async function evaluateRules(conn, m, rules) {
    if (!rules || !rules.length) return
    for (var rule of rules) {
        if (!rule.enabled) continue
        if (rule._lastRun && Date.now() - rule._lastRun < (rule.cooldown || 0) * 1000) continue

        var cond = CONDITIONS[rule.condition.type]
        if (!cond) continue

        try {
            var matched
            if (cond.async) {
                matched = await cond.check(m, rule.condition.param, { conn })
            } else {
                matched = cond.check(m, rule.condition.param)
            }
            if (!matched) continue

            rule._lastRun = Date.now()
            for (var act of rule.actions || []) {
                var actionFn = ACTIONS[act.type]
                if (!actionFn) continue
                try { await actionFn.run(conn, m, act.param) } catch (e) {
                    console.error(`[automod] action ${act.type} gagal:`, e.message)
                }
            }
            return
        } catch (e) {
            console.error(`[automod] rule eval error:`, e.message)
        }
    }
}

// ── Handler utama ──
handler.all = async function(m) {
    try {
        if (m.isBaileys || !m.message || m.fromMe) return
        if (!m.chat || !String(m.chat).endsWith('@g.us')) return

        var chat = db.data.chats?.[m.chat]
        if (!chat?.rules || !chat.rules.length) return

        // ✅ Skip jika pesan adalah command (biar tidak bentrok dengan command handler)
        if (m.isCommand) return

        var meta = await this.groupMetadata(m.chat).catch(() => null)
        if (meta?.participants) {
            var senderP = findParticipant(meta, m.sender || m.key?.participant || '')
            var isAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
            var num = getNumber(m.sender)
            var ownerNum = String(global.nomorown || '').replace(/\D/g, '')
            var isOwner = ownerNum && num === ownerNum
            if (isAdmin || isOwner) return
        }

        await evaluateRules(this, m, chat.rules)
    } catch (e) {
        console.error('[automod] error:', e.message)
    }
}

// ── Command handler ──
var cmdHandler = async (m, { conn, args, command, isOwner }) => {
    if (!m.isGroup) return global.dfail('group', m, conn)

    var meta = await conn.groupMetadata(m.chat).catch(() => null)
    var senderP = findParticipant(meta, m.sender || m.key?.participant || '')
    var isAdmin = senderP?.admin === 'admin' || senderP?.admin === 'superadmin'
    if (!isAdmin && !isOwner) return global.dfail('admin', m, conn)

    var rules = ensureRules(m.chat)
    var sub = (args[0] || '').toLowerCase()

    if (sub === 'list' || command === 'rulelist') {
        if (!rules.length) return m.reply('📋 Belum ada aturan di grup ini.\n\nTambahkan dengan `.rule add <nama> <kondisi> <parameter> <aksi1> [aksi2...]`')
        var text = `📋 *DAFTAR ATURAN GRUP*\n━━━━━━━━━━━━━━━━━━\n\n`
        rules.forEach((r, i) => {
            text += `${i + 1}. *${r.name}* ${r.enabled ? '✅' : '❌'}\n`
            text += `   IF \`${r.condition.type}\`${r.condition.param ? ' = `' + r.condition.param + '`' : ''}\n`
            text += `   THEN ${r.actions.map(a => a.type).join(', ')}\n\n`
        })
        text += FOOTER
        return m.reply(text)
    }

    if (sub === 'add' || command === 'ruleadd') {
        var name = args[1]
        var condType = args[2]
        var condParam = args[3]
        var actionsStr = args[4]

        if (!name || !condType || !actionsStr) {
            return m.reply(
                `❌ Format salah.\n\n` +
                `*Cara pakai:*\n` +
                `\`.rule add <nama> <kondisi> <parameter> <aksi1,aksi2>\`\n\n` +
                `*Kondisi:* ${Object.keys(CONDITIONS).join(', ')}\n\n` +
                `*Aksi:* ${Object.keys(ACTIONS).join(', ')}\n\n` +
                `*Contoh:*\n` +
                `\`.rule add blokir_promo contains promo delete,kick\``
            )
        }

        if (!CONDITIONS[condType]) {
            return m.reply(`❌ Kondisi \`${condType}\` tidak dikenal.\n\nTersedia: ${Object.keys(CONDITIONS).join(', ')}`)
        }

        var actionList = actionsStr.split(',').map(s => s.trim()).filter(Boolean)
        var actions = []
        for (var a of actionList) {
            var [atype, aparam] = a.split('=')
            if (!ACTIONS[atype]) return m.reply(`❌ Aksi \`${atype}\` tidak dikenal.\n\nTersedia: ${Object.keys(ACTIONS).join(', ')}`)
            actions.push({ type: atype, param: aparam || '' })
        }

        rules.push({
            name,
            enabled: true,
            condition: { type: condType, param: condParam === '-' ? '' : (condParam || '') },
            actions,
            cooldown: 0,
            createdAt: Date.now()
        })

        return m.reply(`✅ Aturan *${name}* ditambahkan.\n\nIF \`${condType}\`${condParam !== '-' ? ' = `' + condParam + '`' : ''}\nTHEN ${actions.map(a => a.type).join(', ')}`)
    }

    if (sub === 'del' || command === 'ruledel') {
        var delName = args[1]
        if (!delName) return m.reply('❌ Sebutkan nama aturan yang mau dihapus.\nContoh: `.rule del blokir_promo`')
        var idx = rules.findIndex(r => r.name === delName)
        if (idx === -1) return m.reply(`❌ Aturan \`${delName}\` tidak ditemukan.`)
        rules.splice(idx, 1)
        return m.reply(`✅ Aturan *${delName}* dihapus.`)
    }

    if (sub === 'on' || sub === 'off') {
        var targetName = args[1]
        if (!targetName) return m.reply(`❌ Sebutkan nama aturannya.`)
        var rule = rules.find(r => r.name === targetName)
        if (!rule) return m.reply(`❌ Aturan \`${targetName}\` tidak ditemukan.`)
        rule.enabled = sub === 'on'
        return m.reply(`✅ Aturan *${targetName}* ${sub === 'on' ? 'diaktifkan' : 'dimatikan'}.`)
    }

    if (sub === 'reset') {
        if (!isOwner) return m.reply('Hanya owner yang bisa reset aturan.')
        db.data.chats[m.chat].rules = []
        return m.reply('✅ Semua aturan di grup ini telah direset.')
    }

    return m.reply(
        `📋 *AUTOMOD RULES ENGINE*\n` +
        `━━━━━━━━━━━━━━━━━━\n\n` +
        `*Command:*\n` +
        `• \`.rule list\` — lihat aturan\n` +
        `• \`.rule add <nama> <kondisi> <param> <aksi>\` — tambah aturan\n` +
        `• \`.rule del <nama>\` — hapus aturan\n` +
        `• \`.rule on <nama>\` — aktifkan aturan\n` +
        `• \`.rule off <nama>\` — matikan aturan\n` +
        `• \`.rule reset\` — reset semua (owner)\n\n` +
        `*Kondisi:* ${Object.keys(CONDITIONS).join(', ')}\n\n` +
        `*Aksi:* ${Object.keys(ACTIONS).join(', ')}\n\n` +
        FOOTER
    )
}

handler.command = /^(rule|ruleadd|ruledel|rulelist)$/i
handler.tags = ['group']
handler.help = ['rule list', 'rule add', 'rule del', 'rule on', 'rule off']
handler.group = true
handler.call = cmdHandler

module.exports = handler
