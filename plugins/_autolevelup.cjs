// plugins/_autolevelup.cjs
// Fitur: Auto level up dengan cooldown notifikasi (anti-spam)

var level = require('../lib/levelling.cjs')

// Cooldown notifikasi per user (60 detik)
var cooldownNotif = 60000
var lastNotif = {}

var handler = m => m
handler.before = async function (m) {
    // 1. Guard: user harus terdaftar
    var user = db.data.users[m.sender]
    if (!user) return true
    if (!user.autolevelup) return true
    if (!m.text) return true

    // 2. Simpan level sebelum
    var before = user.level * 1

    // 3. Loop level up dengan batas maksimal (anti infinite loop)
    var maxLoop = 100 // maksimal 100 level per pesan
    var loop = 0
    while (level.canLevelUp(user.level, user.exp, global.multiplier) && loop < maxLoop) {
        user.level++
        loop++
    }

    // 4. Kalau naik level, kirim notifikasi (dengan cooldown)
    if (before !== user.level) {
        // Cek cooldown
        var now = Date.now()
        var last = lastNotif[m.sender] || 0

        if (now - last < cooldownNotif) {
            // Masih dalam cooldown, jangan kirim notifikasi
            // Tapi tetap update role
            if (typeof global.rpg?.role === 'function') {
                user.role = global.rpg.role(user.level).name
            }
            return true
        }

        // Update lastNotif
        lastNotif[m.sender] = now

        // Update role
        if (typeof global.rpg?.role === 'function') {
            user.role = global.rpg.role(user.level).name
        }

        // Kirim notifikasi
        var nama = typeof this.getName === 'function' ? this.getName(m.sender) : m.pushName || 'Kak'
        var txt = `
Selamat, ${nama} telah naik level!
• 🧬Level Sebelumnya : ${before}
• 🧬Level Baru : ${user.level}
• 🧬Role Kamu : ${user.role || '-'}
gunakan *.inventory* untuk mengecek
`.trim()

        try {
            await m.reply(txt)
        } catch (e) {
            console.error('[autolevelup] Gagal kirim notifikasi:', e.message)
        }
    }

    return true
}

handler.disabled = false
module.exports = handler
