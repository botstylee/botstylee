import {
    proto,
    generateWAMessage,
    areJidsSameUser
} from '@whiskeysockets/baileys'
import db from '../lib/database.js'

export async function all(m, chatUpdate) {
    if (m.isBaileys) return
    if (!m.message || !m.msg || !m.msg.fileSha256) return

    var hash = Buffer.from(m.msg.fileSha256).toString('base64')
    if (!(hash in db.data.sticker)) return

    var { text, mentionedJid } = db.data.sticker[hash]
    if (!text) return

    var messages = await generateWAMessage(m.chat, {
        text: text,
        mentions: mentionedJid || []
    }, {
        userJid: this.user.id || this.user.jid,
        quoted: m.quoted?.fakeObj || null
    })
    messages.key.fromMe = areJidsSameUser(m.sender, this.user.id || this.user.jid)
    messages.key.id = m.key.id
    messages.pushName = m.pushName
    if (m.isGroup) {
        messages.key.participant = m.sender
        messages.participant = m.sender
    }

    var msg = {
        ...chatUpdate,
        messages: [proto.WebMessageInfo.create(messages)],
        type: 'append'
    }
    this.ev.emit('messages.upsert', msg)
}
