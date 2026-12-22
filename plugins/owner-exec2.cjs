var cp = require('child_process')
var { promisify } = require('util')
var exec = promisify(cp.exec).bind(cp)

var handler = async (m, { conn, command, text }) => {
    var botJid = conn.user?.jid || conn.user?.id || ''
    var globalJid = global.conn?.user?.jid || global.conn?.user?.id || ''
    if (globalJid && globalJid !== botJid) return
    m.reply('Executing...')
    var o
    try {
        o = await exec(command.trimStart() + ' ' + text.trimEnd())
    } catch (e) {
        o = e
    } finally {
        var { stdout, stderr } = o || {}
        if (stdout?.trim()) m.reply(stdout)
        if (stderr?.trim()) m.reply(stderr)
    }
}
handler.customPrefix = /^[$] /
handler.command = new RegExp
handler.rowner = true
module.exports = handler
