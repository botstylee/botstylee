// Path require diarahkan ke .cjs karena lib/tictactoe sudah kita rename
var TicTacToe = require("../../lib/tictactoe.cjs")

var handler = async (m, { conn, usedPrefix, command, text }) => {
	if (m.isGroup && !db.data.chats[m.chat].antiGame) {
		return m.reply(`Fitur *GAME* belum aktif di grup ini\n\nAktifkan Fitur ini dengan menulis *.enable game*`)
	}

	conn.game = conn.game ? conn.game : {}
	if (Object.values(conn.game).find(room => room.id.startsWith('tictactoe') && [room.game.playerX, room.game.playerO].includes(m.sender))) {
		return m.reply('Kamu masih didalam game')
	}
	
	var room = Object.values(conn.game).find(room => room.state === 'WAITING' && (text ? room.name === text : true))
	
	if (room) {
		m.reply('Partner ditemukan!')
		room.o = m.chat
		room.game.playerO = m.sender
		room.state = 'PLAYING'
		
		var arr = room.game.render().map(v => {
			return {
				X: '❌', O: '⭕',
				1: '1️⃣', 2: '2️⃣', 3: '3️⃣',
				4: '4️⃣', 5: '5️⃣', 6: '6️⃣',
				7: '7️⃣', 8: '8️⃣', 9: '9️⃣',
			} [v]
		})
		
		var str = `
Room ID: ${room.id}
${arr.slice(0, 3).join('')}
${arr.slice(3, 6).join('')}
${arr.slice(6).join('')}
Menunggu @${room.game.currentTurn.split('@')[0]}
Ketik *nyerah* untuk nyerah
`.trim()
		
		if (room.x !== room.o) await conn.reply(room.x, str, m, { mentions: conn.parseMention(str) })
		await conn.reply(room.o, str, m, { mentions: conn.parseMention(str) })
	} else {
		room = {
			id: 'tictactoe-' + (+new Date),
			x: m.chat,
			o: '',
			game: new TicTacToe(m.sender, 'o'),
			state: 'WAITING'
		}
		if (text) room.name = text
		m.reply('Menunggu partner' + (text ? ` mengetik command dibawah ini\n${usedPrefix}${command} ${text}` : ''))
		conn.game[room.id] = room
	}
}

handler.help = ['tictactoe', 'ttt'].map(v => v + ' [custom room name]')
handler.tags = ['game']
handler.command = /^(tictactoe|t{3})$/
handler.level = 12

module.exports = handler
