// ==========================================
// CLASS TICTACTOE DIGABUNG KE SINI
// ==========================================
class TicTacToe {
	constructor(playerX = 'x', playerO = 'o') {
		this.playerX = playerX
		this.playerO = playerO
		this._currentTurn = false
		this._x = 0
		this._o = 0
		this.turns = 0
	}

	get board() { return this._x | this._o }
	get currentTurn() { return this._currentTurn ? this.playerO : this.playerX }
	get enemyTurn() { return this._currentTurn ? this.playerX : this.playerO }

	static check(state) {
		for (var combo of [7, 56, 73, 84, 146, 273, 292, 448])
			if ((state & combo) === combo) return !0
		return !1
	}

	static toBinary(x = 0, y = 0) {
		if (x < 0 || x > 2 || y < 0 || y > 2) throw new Error('invalid position')
		return 1 << x + (3 * y)
	}

	turn(player = 0, x = 0, y) {
		if (this.board === 511) return -3
		var pos = 0
		if (y == null) {
			if (x < 0 || x > 8) return -1
			pos = 1 << x
		} else {
			if (x < 0 || x > 2 || y < 0 || y > 2) return -1
			pos = TicTacToe.toBinary(x, y)
		}
		if (this._currentTurn ^ player) return -2
		if (this.board & pos) return 0
		this[this._currentTurn ? '_o' : '_x'] |= pos
		this._currentTurn = !this._currentTurn
		this.turns++
		return 1
	}

	static render(boardX = 0, boardO = 0) {
		var x = parseInt(boardX.toString(2), 4)
		var y = parseInt(boardO.toString(2), 4) * 2
		return [...(x + y).toString(4).padStart(9, '0')].reverse().map((value, index) => value == 1 ? 'X' : value == 2 ? 'O' : ++index)
	}

	render() {
		return TicTacToe.render(this._x, this._o)
	}

	get winner() {
		var x = TicTacToe.check(this._x)
		var o = TicTacToe.check(this._o)
		return x ? this.playerX : o ? this.playerO : false
	}
}

// ==========================================
// HANDLER PLUGIN
// ==========================================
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
