var handler = async (m, {
	conn,
	usedPrefix,
	command,
	args,
	isOwner,
	isAdmin,
	isROwner,
	isPrems
}) => {
	// === [BOTSTYLEE] Created by Benniismael ===
	// === https://github.com/botstylee/botstylee ===
	// === Dilarang menghapus atau mengklaim sebagai milik sendiri ===
	const _sig = 'Benniismael@botstylee'

	var isEnable = /true|enable|(turn)?on|1/i.test(command)
	var type = (args[0] || '').toLowerCase()
	var isAll = false
	var isUser = false

	if (!db.data.chats) db.data.chats = {}
	if (!db.data.chats[m.chat]) db.data.chats[m.chat] = {}
	var chat = db.data.chats[m.chat]

	if (!db.data.settings) db.data.settings = {}
	if (!db.data.settings[conn.user.jid || conn.user.id]) db.data.settings[conn.user.jid || conn.user.id] = {}
	var bot = db.data.settings[conn.user.jid || conn.user.id]

	if (!db.data.users) db.data.users = {}
	if (!db.data.users[m.sender]) db.data.users[m.sender] = {}
	var user = db.data.users[m.sender]

	// FIX: verifikasi ulang isAdmin via groupMetadata live (hindari cache basi)
	var liveIsAdmin = false
	var liveIsBotAdmin = false
	if (m.isGroup) {
		try {
			var meta = await conn.groupMetadata(m.chat)
			var me = meta.participants.find(p => p.id === m.sender)
			liveIsAdmin = me?.admin === 'admin' || me?.admin === 'superadmin'
			var botP = meta.participants.find(p => p.id === (conn.user.jid || conn.user.id))
			liveIsBotAdmin = botP?.admin === 'admin' || botP?.admin === 'superadmin'
		} catch (e) {
			// metadata gagal → anggap bukan admin
			liveIsAdmin = false
			liveIsBotAdmin = false
		}
	}
	// Gunakan liveIsAdmin, bukan isAdmin dari handler (yang bisa basi)
	var canManageGroup = m.isGroup && (liveIsAdmin || isOwner)

	// FIX: helper untuk fitur grup — WAJIB grup, dan WAJIB admin/owner live
	var requireGroupAdmin = () => {
		if (!m.isGroup) { global.dfail('group', m, conn); throw false }
		if (!canManageGroup) { global.dfail('admin', m, conn); throw false }
	}

	// FIX: helper untuk fitur kick — disable HANYA owner
	var requireOwnerToDisable = () => {
		if (!isEnable && !isOwner) throw 'Hanya owner yang bisa mematikan fitur ini'
	}

	// FIX: set _enabledBy saat enable
	var setFlag = (key) => {
		chat[key] = isEnable
		if (isEnable) chat[key + '_enabledBy'] = m.sender
		else delete chat[key + '_enabledBy']
	}

	console.log('[enable]', { type, isEnable, chat: m.chat, liveIsAdmin, isOwner })

	switch (type) {
		case 'welcome':
			requireGroupAdmin()
			if (chat.welcome && isEnable) throw 'welcome telah aktif di chat ini'
			if (!chat.welcome && isEnable === false) throw 'welcome belum aktif di chat ini'
			setFlag('welcome')
			break

		case 'autosticker':
		case 'autostick':
		case 'autostik':
			requireGroupAdmin()
			if (chat.stiker && isEnable) throw 'autostiker telah aktif di chat ini'
			if (!chat.stiker && isEnable === false) throw 'autostiker belum aktif di chat ini'
			setFlag('stiker')
			break

		case 'simi':
		case 'simsimi':
			requireGroupAdmin()
			if (chat.simi && isEnable) throw 'simsimi telah aktif di chat ini'
			if (!chat.simi && isEnable === false) throw 'simsimi belum aktif di chat ini'
			setFlag('simi')
			break

		case 'antilink':
			requireGroupAdmin()
			if (chat.antiLink && isEnable) throw 'antiLink telah aktif di chat ini'
			if (!chat.antiLink && isEnable === false) throw 'antiLink belum aktif di chat ini'
			setFlag('antiLink')
			break

		case 'antiswgrup':
		case 'antisw':
		case 'antiswgroup':
			requireGroupAdmin()
			if (chat.antiSwGrup && isEnable) throw 'antiSwGrup telah aktif di chat ini'
			if (!chat.antiSwGrup && isEnable === false) throw 'antiSwGrup belum aktif di chat ini'
			setFlag('antiSwGrup')
			break

		case 'public':
			isAll = true
			if (!isROwner) { global.dfail('rowner', m, conn); throw false }
			if (!bot.self && isEnable) throw 'public telah diaktifkan pada bot ini.'
			if (bot.self && isEnable === false) throw 'public telah dimatikan pada bot ini.'
			bot.self = !isEnable
			break

		// === FITUR KEAMANAN TANPA KICK ===
		case 'antiflood':
			requireGroupAdmin()
			if (chat.antiFlood && isEnable) throw 'antiFlood telah aktif di chat ini'
			if (!chat.antiFlood && isEnable === false) throw 'antiFlood belum aktif di chat ini'
			setFlag('antiFlood')
			break

		case 'antimedia':
			requireGroupAdmin()
			if (chat.antiMedia && isEnable) throw 'antiMedia telah aktif di chat ini'
			if (!chat.antiMedia && isEnable === false) throw 'antiMedia belum aktif di chat ini'
			setFlag('antiMedia')
			break

		case 'antitagsw':
			requireGroupAdmin()
			if (chat.antiTagSW && isEnable) throw 'antiTagSW telah aktif di chat ini'
			if (!chat.antiTagSW && isEnable === false) throw 'antiTagSW belum aktif di chat ini'
			setFlag('antiTagSW')
			break

		// === FITUR KEAMANAN DENGAN KICK — disable hanya owner ===
		case 'antikudeta':
			requireGroupAdmin()
			requireOwnerToDisable()
			if (chat.antiKudeta && isEnable) throw 'antiKudeta telah aktif di chat ini'
			if (!chat.antiKudeta && isEnable === false) throw 'antiKudeta belum aktif di chat ini'
			setFlag('antiKudeta')
			break

		case 'antihidetag':
			requireGroupAdmin()
			requireOwnerToDisable()
			if (chat.antiHidetag && isEnable) throw 'antiHidetag telah aktif di chat ini'
			if (!chat.antiHidetag && isEnable === false) throw 'antiHidetag belum aktif di chat ini'
			setFlag('antiHidetag')
			break

		case 'antifakeadmin':
			requireGroupAdmin()
			requireOwnerToDisable()
			if (chat.antiFakeAdmin && isEnable) throw 'antiFakeAdmin telah aktif di chat ini'
			if (!chat.antiFakeAdmin && isEnable === false) throw 'antiFakeAdmin belum aktif di chat ini'
			setFlag('antiFakeAdmin')
			break

		case 'antiphishing':
			requireGroupAdmin()
			requireOwnerToDisable()
			if (chat.antiPhishing && isEnable) throw 'antiPhishing telah aktif di chat ini'
			if (!chat.antiPhishing && isEnable === false) throw 'antiPhishing belum aktif di chat ini'
			setFlag('antiPhishing')
			break

		case 'antiviruslink':
			requireGroupAdmin()
			requireOwnerToDisable()
			if (chat.antiVirusLink && isEnable) throw 'antiVirusLink telah aktif di chat ini'
			if (!chat.antiVirusLink && isEnable === false) throw 'antiVirusLink belum aktif di chat ini'
			setFlag('antiVirusLink')
			break

		case 'antispamcall':
			requireGroupAdmin()
			requireOwnerToDisable()
			if (chat.antiSpamCall && isEnable) throw 'antiSpamCall telah aktif di chat ini'
			if (!chat.antiSpamCall && isEnable === false) throw 'antiSpamCall belum aktif di chat ini'
			setFlag('antiSpamCall')
			break

		case 'antiforceclose':
			requireGroupAdmin()
			requireOwnerToDisable()
			if (chat.antiForceClose && isEnable) throw 'antiForceClose telah aktif di chat ini'
			if (!chat.antiForceClose && isEnable === false) throw 'antiForceClose belum aktif di chat ini'
			setFlag('antiForceClose')
			break

		case 'antimetaai':
			requireGroupAdmin()
			requireOwnerToDisable()
			if (chat.antiMetaAI && isEnable) throw 'antiMetaAI telah aktif di chat ini'
			if (!chat.antiMetaAI && isEnable === false) throw 'antiMetaAI belum aktif di chat ini'
			setFlag('antiMetaAI')
			break

		default:
			if (!/[01]/.test(command)) return m.reply(`
List option:
| welcome
| autosticker
| simi
| antilink
| antiswgrup
| public
| antiflood
| antimedia
| antitagsw
| antikudeta (owner-only disable)
| antihidetag (owner-only disable)
| antifakeadmin (owner-only disable)
| antiphishing (owner-only disable)
| antiviruslink (owner-only disable)
| antispamcall (owner-only disable)
| antiforceclose (owner-only disable)
| antimetaai (owner-only disable)
Contoh:
${usedPrefix}enable welcome
${usedPrefix}disable welcome
`.trim())
			throw false
	}

	m.reply(`
*${type}* berhasil di *${isEnable ? 'nyala' : 'mati'}*kan ${isAll ? 'untuk bot ini' : isUser ? '' : 'untuk chat ini'}

_Fitur keamanan oleh Benniismael_
`.trim())
}

handler.help = ['en', 'dis'].map(v => v + 'able *option*')
handler.tags = ['group', 'owner']
handler.command = /^((en|dis)able|(tru|fals)e|(turn)?o(n|ff)|[01])$/i

module.exports = handler
