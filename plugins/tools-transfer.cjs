var items = ['mp', 'coin', 'tokenfree', 'tokenpremium', 'tokenupgrade', 'ruby', 'limit']
var confirmation = {}

async function handler(m, { conn, args, usedPrefix, command }) {
    if (confirmation[m.sender]) return m.reply('Kamu sedang melakukan transfer!\nKetik *N* untuk membatalkan')

    var user = db.data.users[m.sender]
    var item = items.filter(v => v in user && typeof user[v] === 'number')
    var lol = `Use format ${usedPrefix}${command} [type] [value] [number]
Example: ${usedPrefix}${command} mp 9999 @621927237001

📍 Transferable items:
${item.map(v => v).join('\n')}
`.trim()

    var type = (args[0] || '').toLowerCase()
    if (!item.includes(type)) return m.reply(lol)

    var count = Math.min(Number.MAX_SAFE_INTEGER, Math.max(1, (isNumber(args[1]) ? parseInt(args[1]) : 1))) * 1
    var who = m.mentionedJid?.[0] || (args[2] ? args[2].replace(/[@ .+-]/g, '') + '@s.whatsapp.net' : '')
    if (!who) return m.reply('Tag salah satu, atau ketik nomornya!')
    if (!(who in db.data.users)) return m.reply(`User ${who} not in database`)
    if (user[type] * 1 < count) return m.reply(`Your *${type}* is less *${count - user[type]}*`)

    var confirm = `
*––––––『 TRANSFER 』––––––*
*🗂️ Type:* ${type}
*🧮 Count:* ${count}
*📨 To:* @${(who || '').replace(/@s\.whatsapp\.net/g, '')}

⏰ Timeout *60* detik
`.trim() + '\n\nKetik *Y* atau *N*'

    await conn.reply(m.chat, confirm, m, { mentions: [who] })

    confirmation[m.sender] = {
        sender: m.sender,
        to: who,
        message: m,
        type,
        count,
        timeout: setTimeout(() => {
            delete confirmation[m.sender]
            m.reply('Timeout')
        }, 60 * 1000)
    }
}

handler.before = async function (m) {
    if (m.isBaileys) return
    if (!(m.sender in confirmation)) return
    if (!m.text) return

    var { timeout, sender, message, to, type, count } = confirmation[m.sender]
    if (m.id === message.id) return

    var user = db.data.users[sender]
    var _user = db.data.users[to]

    if (/(✖️|n(o)?)/i.test(m.text)) {
        clearTimeout(timeout)
        delete confirmation[sender]
        return m.reply('Reject')
    }

    if (/(✔️|y(es)?)/i.test(m.text)) {
        var previous = user[type] * 1
        var _previous = _user[type] * 1
        user[type] -= count * 1
        _user[type] += count * 1

        if (previous > user[type] * 1 && _previous < _user[type] * 1) {
            m.reply(`*––––––『 TRANSFER 』––––––*\n*📊 Status:* Succes\n*🗂️ Type:* ${type}\n*🧮 Count:* ${count}\n*📨 To:* @${(to || '').replace(/@s\.whatsapp\.net/g, '')}`, null, { mentions: [to] })
        } else {
            user[type] = previous
            _user[type] = _previous
            m.reply(`*––––––『 TRANSFER 』––––––*\n*📊 Status:* Failed\n*📍 Item:* ${count} ${type}\n*📨 To:* @${(to || '').replace(/@s\.whatsapp\.net/g, '')}`, null, { mentions: [to] })
        }
        clearTimeout(timeout)
        delete confirmation[sender]
    }
}

handler.help = ['transfer', 'tf'].map(v => v + ' [type] [jumlah] [@tag]')
handler.tags = ['tools']
handler.command = /^(transfer|tf)$/i
handler.disabled = false

module.exports = handler

function isNumber(x) { return !isNaN(x) }
