global.math = global.math ? global.math : {}

var handler = async (m, { conn, text }) => {
    var id = m.chat
    if (id in global.math) {
        clearTimeout(global.math[id][3])
        delete global.math[id]
        return m.reply('Hmmm...ngecheat?')
    }

    var val = text
        .replace(/[^0-9\-\/+*×÷πEe()piPI/]/g, '')
        .replace(/×/g, '*')
        .replace(/÷/g, '/')
        .replace(/π|pi/gi, 'Math.PI')
        .replace(/e/gi, 'Math.E')
        .replace(/\/+/g, '/')
        .replace(/\++/g, '+')
        .replace(/-+/g, '-')

    var format = val
        .replace(/Math\.PI/g, 'π')
        .replace(/Math\.E/g, 'e')
        .replace(/\//g, '÷')
        .replace(/\*×/g, '×')

    try {
        var result = (new Function('return ' + val))()
        if (!result) throw result
        m.reply(`*${format}* = _${result}_`)
    } catch (e) {
        if (e == undefined) throw 'Isinya?'
        throw 'Format salah, hanya 0-9 dan Simbol -, +, *, /, ×, ÷, π, e, (, ) yang disupport'
    }
}

handler.help = ['calc <expression>']
handler.tags = ['tools']
handler.command = /^(calc(ulat(e|or))?|kalk(ulator)?)$/i
module.exports = handler
