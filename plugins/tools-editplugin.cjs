var fs = require('fs')
var path = require('path')
var syntaxerror = require('syntax-error')

var PLUGIN_DIR = path.join(process.cwd(), 'plugins')
var editSessions = new Map()

setInterval(() => {
    var now = Date.now()
    for (var [jid, sess] of editSessions) {
        if (now - sess.createdAt > 10 * 60 * 1000) editSessions.delete(jid)
    }
}, 60 * 1000).unref()

function sanitizeFilename(name) {
    name = (name || '').trim()
    if (!/^[a-zA-Z0-9_\-.]+\.(cjs|js)$/.test(name)) return null
    if (name.includes('..') || name.includes('/') || name.includes('\\')) return null
    return name
}

function validateSyntax(code, filename) {
    return syntaxerror(code, filename, { sourceType: 'module', allowAwaitOutsideFunction: true }) || null
}

async function reloadPlugin(conn, filename) {
    try {
        var pluginsMod = await import('../lib/plugins.js')
        if (pluginsMod.reload) {
            await pluginsMod.reload({
                logger: conn.logger,
                pluginFolder: PLUGIN_DIR,
                pluginFilter: f => /\.(m|c)?js$/.test(f)
            }, null, filename)
        }
    } catch (e) { console.error('[editplugin] Gagal reload:', e) }
}

function truncateCode(code, maxLines = 30) {
    var lines = code.split('\n')
    if (lines.length <= maxLines) return code
    return lines.slice(0, maxLines).join('\n') + `\n\n... (${lines.length - maxLines} baris lagi)`
}

var handler = async (m, { conn, usedPrefix, command, args, isOwner, isROwner }) => {
    if (!isOwner && !isROwner) return conn.reply(m.chat, '❌ Command ini hanya untuk *owner bot*.', m)
    var sub = (command || '').toLowerCase()

    if (sub === 'editplugin') {
        var filename = sanitizeFilename(args[0])
        if (!filename) return conn.reply(m.chat, `❌ Nama file tidak valid.\n\nFormat: *${usedPrefix}editplugin nama.cjs*`, m)
        var filepath = path.join(PLUGIN_DIR, filename)
        if (!fs.existsSync(filepath)) return conn.reply(m.chat, `❌ File *${filename}* tidak ditemukan.`, m)
        var oldCode = fs.readFileSync(filepath, 'utf8')
        editSessions.set(m.sender, { filename, chatJid: m.chat, createdAt: Date.now() })
        return conn.reply(m.chat, `✏️ *EDIT PLUGIN (ONE-SHOT)*\n\n📁 File: *${filename}*\n📏 Ukuran lama: ${oldCode.length} karakter (${oldCode.split('\n').length} baris)\n\n*Preview kode lama:*\n\`\`\`\n${truncateCode(oldCode, 10)}\n\`\`\`\n\nSekarang *reply pesan ini* dengan kode BARU.\n⏱️ Session berlaku 10 menit.\n❌ Batalkan dengan *${usedPrefix}canceledit*`, m)
    }

    if (sub === 'canceledit') {
        var had = editSessions.delete(m.sender)
        return conn.reply(m.chat, had ? '✅ Session edit dibatalkan.' : 'ℹ️ Tidak ada session edit aktif.', m)
    }

    if (sub === 'viewplugin') {
        var filename4 = sanitizeFilename(args[0])
        if (!filename4) return conn.reply(m.chat, '❌ Nama file tidak valid. Contoh: *.viewplugin sticker.cjs*', m)
        var filepath4 = path.join(PLUGIN_DIR, filename4)
        if (!fs.existsSync(filepath4)) return conn.reply(m.chat, `❌ File *${filename4}* tidak ditemukan.`, m)
        var code = fs.readFileSync(filepath4, 'utf8')
        if (code.length > 4000) {
            return conn.reply(m.chat, `📁 *${filename4}*\n📏 ${code.length} karakter (${code.split('\n').length} baris)\n\nPreview 20 baris pertama:\n\n\`\`\`\n${truncateCode(code, 20)}\n\`\`\``, m)
        }
        return conn.reply(m.chat, '```\n' + code + '\n```', m)
    }
}

handler.before = async function (m, { conn, usedPrefix, isOwner, isROwner }) {
    if (!isOwner && !isROwner) return false
    if (m.isBaileys || m.fromMe) return false
    var sess = editSessions.get(m.sender)
    if (!sess) return false
    if (!m.quoted) return false
    var quotedFromBot = m.quoted.fromMe || m.quoted.isBaileys
    if (!quotedFromBot) return false
    var quotedText = m.quoted.text || ''
    if (!/EDIT PLUGIN \(ONE-SHOT\)/i.test(quotedText)) return false
    var newCode = m.text
    if (!newCode || typeof newCode !== 'string') return false
    var err = validateSyntax(newCode, sess.filename)
    if (err) {
        await conn.reply(m.chat, `❌ *Syntax Error:*\n\n\`\`\`\n${err.message}\n\`\`\`\n\nCoba kirim ulang kode yang benar.`, m)
        return true
    }
    var filepath = path.join(PLUGIN_DIR, sess.filename)
    var backupPath = filepath + '.bak-' + Date.now()
    try {
        fs.copyFileSync(filepath, backupPath)
        fs.writeFileSync(filepath, newCode, 'utf8')
        await reloadPlugin(conn, sess.filename)
        editSessions.delete(m.sender)
        await conn.reply(m.chat, `✅ *BERHASIL DIUPDATE*\n\n📁 File: \`${sess.filename}\`\n📏 Ukuran baru: ${newCode.length} karakter (${newCode.split('\n').length} baris)\n💾 Backup: \`${path.basename(backupPath)}\`\n🔄 Plugin sudah di-reload otomatis.`, m)
    } catch (e) {
        console.error('[editplugin] Save error:', e)
        await conn.reply(m.chat, `❌ Gagal menyimpan: ${e.message}`, m)
    }
    return true
}

handler.help = ['editplugin <nama.cjs>', 'canceledit', 'viewplugin <nama.cjs>']
handler.tags = ['owner', 'tools']
handler.command = /^(editplugin|canceledit|viewplugin)$/i
handler.owner = true
handler.rowner = true
module.exports = handler
