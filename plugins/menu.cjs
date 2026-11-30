const fs = require('fs')
const path = require('path')
const moment = require('moment-timezone')

const DEFAULT_MENU = {
    before: [
        '│============================',
        '├ %greeting, %name!',
        '├ Nama: %name',
        '├ Role: %role',
        '├ Hari: *%week %weton*',
        '├ Tanggal: *%date*',
        '├ Waktu: *%time*',
        '├ Uptime: *%uptime*',
        '│============================'
    ].join('\n'),
    header: '┌◪「*%emoji %category*ッ」◪',
    body: '├❏ %cmd %badge',
    footer: '└============================',
    after: [
        '',
        '│============================',
        '├ 📦 %npmname v%version',
        '├ 🌐 %github',
        '├ 👥 Total User: %totaluser',
        '├ 💬 Total Chat: %totalchat',
        '├ 🏰 Total Guild: %totalguild',
        '│============================'
    ].join('\n')
}

const TAGS = {
    main: { name: 'Main', emoji: '🏠' },
    sticker: { name: 'Sticker', emoji: '🖼️' },
    primbon: { name: 'Primbon Jawa', emoji: '🔮' },
    game: { name: 'Games', emoji: '🎮' },
    rpg: { name: 'RPG Games', emoji: '⚔️' },
    xp: { name: 'Exp & Limit', emoji: '📈' },
    kerang: { name: 'Kerang Ajaib', emoji: '🐚' },
    admin: { name: 'Admin', emoji: '🛡️' },
    group: { name: 'Group', emoji: '👥' },
    guild: { name: 'Guild War', emoji: '🏰' },
    premium: { name: 'Premium', emoji: '💎' },
    textpro: { name: 'Textpro', emoji: '🎨' },
    ephoto: { name: 'Ephoto', emoji: '🖌️' },
    photooxy: { name: 'Photooxy', emoji: '🌈' },
    photofunia: { name: 'Photofunia', emoji: '📸' },
    internet: { name: 'Internet', emoji: '🌐' },
    anonymous: { name: 'Anonymous Chat', emoji: '🕵️' },
    downloader: { name: 'Downloader', emoji: '⬇️' },
    tools: { name: 'Tools', emoji: '🔧' },
    wattpadz: { name: 'Wattpadz', emoji: '📚' },
    anime: { name: 'Anime', emoji: '🌸' },
    audio: { name: 'Audio', emoji: '🎵' },
    fun: { name: 'Fun', emoji: '🎉' },
    database: { name: 'Database', emoji: '🗄️' },
    vote: { name: 'Voting', emoji: '🗳️' },
    absen: { name: 'Absen', emoji: '✋' },
    owner: { name: 'Owner', emoji: '👑' },
    user: { name: 'User', emoji: '👤' },
    advanced: { name: 'Advanced', emoji: '🧠' },
    info: { name: 'Info', emoji: 'ℹ️' }
}

function greeting() {
    const hour = Number(moment().tz('Asia/Jakarta').format('H'))
    if (hour >= 18) return 'Selamat malam'
    if (hour >= 15) return 'Selamat sore'
    if (hour >= 10) return 'Selamat siang'
    return 'Selamat pagi'
}

function clockString(milliseconds) {
    const ms = Number(milliseconds)
    if (!Number.isFinite(ms) || ms < 0) return '--:--:--'
    const hours = Math.floor(ms / 3600000)
    const minutes = Math.floor(ms / 60000) % 60
    const seconds = Math.floor(ms / 1000) % 60
    return [hours, minutes, seconds].map(v => String(v).padStart(2, '0')).join(':')
}

function badge(entry) {
    let b = ''
    if (entry.limit) b += 'Ⓛ'
    if (entry.premium) b += 'Ⓟ'
    return b
}

const handler = async (m, { conn, usedPrefix = '.' } = {}) => {
    try {
        const database = global.db?.data
        const user = database?.users?.[m.sender] || {}

        if (!user.registered) {
            return conn.reply(
                m.chat,
                `*Kamu belum terdaftar!*\n\nSilakan daftar dulu:\n*${usedPrefix}daftar nama.umur*\n\nContoh:\n*${usedPrefix}daftar Budi.17*`,
                m
            )
        }

        const name = await Promise.resolve(conn.getName(m.sender)).catch(() => m.pushName || 'Teman')
        const me = await Promise.resolve(conn.getName(conn.user?.jid || conn.user?.id || '')).catch(() => 'Bot')
        const now = moment().tz('Asia/Jakarta')

        let packageInfo = {}
        try {
            packageInfo = JSON.parse(await fs.promises.readFile(path.join(process.cwd(), 'package.json'), 'utf8'))
        } catch {}

        let pluginsList = []
        try {
            const pluginsModule = await import('../lib/plugins.js')
            pluginsList = Object.values(pluginsModule.plugins || {}).filter(
                p => p && typeof p === 'function' && !p.disabled
            )
        } catch (e) {
            console.error('[menu] Gagal load plugins:', e.message)
            pluginsList = Object.values(global.plugins || {}).filter(
                p => p && typeof p === 'function' && !p.disabled
            )
        }

        const entries = pluginsList.map(plugin => ({
            help: (Array.isArray(plugin.help) ? plugin.help : [plugin.help]).filter(Boolean),
            tags: (Array.isArray(plugin.tags) ? plugin.tags : [plugin.tags]).filter(Boolean),
            customPrefix: Object.prototype.hasOwnProperty.call(plugin, 'customPrefix'),
            limit: !!plugin.limit,
            premium: !!plugin.premium
        }))

        const menuConfig = global.menu || conn.menu || {}
        const before = menuConfig.before || DEFAULT_MENU.before
        const header = menuConfig.header || DEFAULT_MENU.header
        const body = menuConfig.body || DEFAULT_MENU.body
        const footer = menuConfig.footer || DEFAULT_MENU.footer
        const after = menuConfig.after || DEFAULT_MENU.after

        const weton = ['Pahing', 'Pon', 'Wage', 'Kliwon', 'Legi'][
            Math.floor(now.valueOf() / 86400000 + 3) % 5
        ]

        const seen = new Set()
        const sections = Object.entries(TAGS).map(([tag, category]) => {
            const commands = entries
                .filter(entry => entry.tags.includes(tag))
                .flatMap(entry =>
                    entry.help.map(command => {
                        const cmd = entry.customPrefix ? command : `${usedPrefix}${command}`
                        if (seen.has(cmd)) return null
                        seen.add(cmd)
                        return body
                            .replace(/%cmd/g, cmd)
                            .replace(/%badge/g, badge(entry))
                            .replace(/%islimit/g, entry.limit ? 'Ⓛ' : '')
                            .replace(/%isPremium/g, entry.premium ? 'Ⓟ' : '')
                            .trim()
                    })
                )
                .filter(Boolean)

            if (!commands.length) return ''
            return `${header
                .replace(/%category/g, category.name)
                .replace(/%emoji/g, category.emoji)}\n${commands.join('\n')}\n${footer}`
        }).filter(Boolean)

        if (!sections.length) {
            return conn.reply(
                m.chat,
                '*Menu kosong!* Pastikan folder `plugins/` berisi plugin dengan `handler.help` dan `handler.tags`.',
                m
            )
        }

        let text = [before, ...sections, after].filter(Boolean).join('\n')

        const replacements = {
            p: usedPrefix,
            name,
            role: user.role || 'Beginner',
            me,
            npmname: packageInfo.name || 'Botstylee',
            npmdesc: packageInfo.description || '',
            version: packageInfo.version || '1.0.0',
            github:
                packageInfo.homepage?.url ||
                packageInfo.homepage ||
                'https://github.com/botstylee/botstylee',
            greeting: greeting(),
            week: now.format('dddd'),
            weton,
            date: now.format('dddd, D MMMM YYYY'),
            dateIslamic: new Intl.DateTimeFormat('id-ID-u-ca-islamic', {
                day: 'numeric',
                month: 'long',
                year: 'numeric'
            }).format(now.toDate()),
            time: now.format('HH:mm:ss'),
            uptime: clockString(process.uptime() * 1000),
            muptime: clockString(process.uptime() * 1000),
            totaluser: Object.keys(database?.users || {}).length,
            totalchat: Object.keys(database?.chats || {}).length,
            totalguild: Object.keys(database?.guilds || {}).length
        }

        text = text.replace(/%([a-zA-Z]+)/g, (match, key) =>
            Object.prototype.hasOwnProperty.call(replacements, key) ? String(replacements[key]) : match
        )

        await conn.sendMessage(m.chat, { text: text.trim() }, { quoted: m })
    } catch (error) {
        console.error('[menu plugin]', error)
        await conn
            .sendMessage(m.chat, { text: 'Maaf, menu sedang error. Cek log bot.' }, { quoted: m })
            .catch(() => {})
    }
}

handler.help = ['menu', 'help', '?']
handler.tags = ['main']
handler.command = /^(menu|help|\?)$/i

module.exports = handler
