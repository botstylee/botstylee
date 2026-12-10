
// https://github.com/Nurutomo/wabot-aq/issues/490
export function serialize() {
	var MediaType = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage']
	return Object.defineProperties(proto.WebMessageInfo.prototype, {
		conn: {
			value: global.conn,
			enumerable: false,
			writable: true
		},
		id: {
			get() {
				return this.key?.id
			}
		},
		isBaileys: {
			get() {
				return this.id?.length === 16 || this.id?.startsWith('3EB0') && this.id?.length === 12 || false
			}
		},
		chat: {
			get() {
				var senderKeyDistributionMessage = this.message?.senderKeyDistributionMessage?.groupId
				return (
					this.key?.remoteJid ||
					(senderKeyDistributionMessage &&
						senderKeyDistributionMessage !== 'status@broadcast' &&
						senderKeyDistributionMessage
					) || ''
				).decodeJid()
			}
		},
		isGroup: {
			get() {
				return this.chat.endsWith('@g.us')
			},
			enumerable: true
		},
		sender: {
			get() {
				return this.conn?.decodeJid(this.key?.fromMe && this.conn?.user.id || this.participant || this.key.participant || this.chat || '')
			},
			enumerable: true
		},
		fromMe: {
			get() {
				return this.key?.fromMe || areJidsSameUser(this.conn?.user.id, this.sender) || false
			}
		},
		mtype: {
			get() {
				if (!this.message) return ''
				var type = Object.keys(this.message)
				return (!['senderKeyDistributionMessage', 'messageContextInfo'].includes(type[0]) && type[0]) || // Sometimes message in the front
					(type.length >= 3 && type[1] !== 'messageContextInfo' && type[1]) || // Sometimes message in midle if mtype length is greater than or equal to 3
					type[type.length - 1] // common case
			},
			enumerable: true
		},
		msg: {
			get() {
				if (!this.message) return null
				return this.message[this.mtype]
			}
		},
		mediaMessage: {
			get() {
				if (!this.message) return null
				var Message = ((this.msg?.url || this.msg?.directPath) ? {
					...this.message
				} : extractMessageContent(this.message)) || null
				if (!Message) return null
				var mtype = Object.keys(Message)[0]
				return MediaType.includes(mtype) ? Message : null
			},
			enumerable: true
		},
		mediaType: {
			get() {
				var message
				if (!(message = this.mediaMessage)) return null
				return Object.keys(message)[0]
			},
			enumerable: true,
		},
		quoted: {
			get() {
				/**
				 * @type {ReturnType<typeof makeWASocket>}
				 */
				var self = this
				var msg = self.msg
				var contextInfo = msg?.contextInfo
				var quoted = contextInfo?.quotedMessage
				if (!msg || !contextInfo || !quoted) return null
				var type = Object.keys(quoted)[0]
				var q = quoted[type]
				var text = typeof q === 'string' ? q : q.text
				return Object.defineProperties(JSON.parse(JSON.stringify(typeof q === 'string' ? {
					text: q
				} : q)), {
					mtype: {
						get() {
							return type
						},
						enumerable: true
					},
					mediaMessage: {
						get() {
							var Message = ((q.url || q.directPath) ? {
								...quoted
							} : extractMessageContent(quoted)) || null
							if (!Message) return null
							var mtype = Object.keys(Message)[0]
							return MediaType.includes(mtype) ? Message : null
						},
						enumerable: true
					},
					mediaType: {
						get() {
							var message
							if (!(message = this.mediaMessage)) return null
							return Object.keys(message)[0]
						},
						enumerable: true,
					},
					id: {
						get() {
							return contextInfo.stanzaId
						},
						enumerable: true
					},
					chat: {
						get() {
							return contextInfo.remoteJid || self.chat
						},
						enumerable: true
					},
					isBaileys: {
						get() {
							return this.id?.length === 16 || this.id?.startsWith('3EB0') && this.id.length === 12 || false
						},
						enumerable: true
					},
					sender: {
						get() {
							return (contextInfo.participant || this.chat || '').decodeJid()
						},
						enumerable: true
					},
					fromMe: {
						get() {
							return areJidsSameUser(this.sender, self.conn?.user.jid)
						},
						enumerable: true,
					},
					text: {
						get() {
							return text || this.caption || this.contentText || this.selectedDisplayText || ''
						},
						enumerable: true
					},
					mentionedJid: {
						get() {
							return q.contextInfo?.mentionedJid || self.getQuotedObj()?.mentionedJid || []
						},
						enumerable: true
					},
					name: {
						get() {
							var sender = this.sender
							return sender ? self.conn?.getName(sender) : null
						},
						enumerable: true
					},
					vM: {
						get() {
							return proto.WebMessageInfo.fromObject({
								key: {
									fromMe: this.fromMe,
									remoteJid: this.chat,
									id: this.id
								},
								message: quoted,
								...(self.isGroup ? {
									participant: this.sender
								} : {})
							})
						}
					},
					fakeObj: {
						get() {
							return this.vM
						}
					},
					download: {
						value(saveToFile = false) {
							var mtype = this.mediaType
							return self.conn?.downloadM(this.mediaMessage[mtype], mtype.replace(/message/i, ''), {
								saveToFile
							})
						},
						enumerable: true,
						configurable: true,
					},
					reply: {
						/**
						 * Reply to quoted message
						 * @param {String|Object} text
						 * @param {String|false} chatId
						 * @param {Object} options
						 */
						value(text, chatId, options) {
							return self.conn?.reply(chatId ? chatId : self.chat, text, this.vM, options)
						},
						enumerable: true,
					},
					replyHydrated: {
						/**
						 * Reply Hydrated to quoted message
						 * @param {String} text
						 * @param {String} footer
						 * @param {fs.PathLike} buffer
						 * @param {String|string[]} url
						 * @param {String|string[]} urlText
						 * @param {String|string[]} call
						 * @param {String|string[]} callText
						 * @param {String[][]} buttons
						 * @param {String|false} chatId
						 * @param {Object} options
						 */
						value(text, footer, buffer, url, urlText, call, callText, buttons, chatId, options) {
							return self.conn?.sendHydrated(chatId ? chatId : self.chat, text, footer, buffer, url, urlText, call, callText, buttons, this.vM, options)
						},
						enumerable: true,
					},
					copy: {
						/**
						 * Copy quoted message
						 */
						value() {
							var M = proto.WebMessageInfo
							return smsg(self.conn, M.fromObject(M.toObject(this.vM)))
						},
						enumerable: true,
					},
					forward: {
						/**
						 * Forward quoted message
						 * @param {String} jid
						 * @param {Boolean} forceForward
						 * @param {Object} options
						 */
						value(jid, force = false, options) {
							return self.conn?.sendMessage(jid, {
								forward: this.vM,
								force,
								...options
							}, {
								...options
							})
						},
						enumerable: true,
					},
					copyNForward: {
						/**
						 * Exact Forward quoted message
						 * @param {String} jid
						 * @param {Boolean|Number} forceForward
						 * @param {Object} options
						 */
						value(jid, forceForward = false, options) {
							return self.conn?.copyNForward(jid, this.vM, forceForward, options)
						},
						enumerable: true,
					},
					cMod: {
						/**
						 * Modify quoted Message
						 * @param {String} jid
						 * @param {String} text
						 * @param {String} sender
						 * @param {Object} options
						 */
						value(jid, text = '', sender = this.sender, options = {}) {
							return self.conn?.cMod(jid, this.vM, text, sender, options)
						},
						enumerable: true,
					},
					delete: {
						/**
						 * Delete quoted message
						 */
						value() {
							return self.conn?.sendMessage(self.chat, {
								delete: this.vM.key
							})
						},
						enumerable: true,
					},
					react: {
						/**
						 * React to quoted message
						 * @param {String} text
						 */
						value(text) {
							return self.conn?.sendMessage(self.chat, {
								react: {
									text,
									key: this.vM.key
								}
							})
						},
						enumerable: true,
					}
				})
			},
			enumerable: true
		},
		_text: {
			value: null,
			writable: true,
		},
		text: {
			get() {
				var msg = this.msg
				var text = (typeof msg === 'string' ? msg : msg?.text) || msg?.caption || msg?.contentText || ''
				return typeof this._text === 'string' ? this._text : '' || (typeof text === 'string' ? text : (
					text?.selectedDisplayText ||
					text?.hydratedTemplate?.hydratedContentText ||
					text
				)) || ''
			},
			set(str) {
				return this._text = str
			},
			enumerable: true
		},
		mentionedJid: {
			get() {
				return this.msg?.contextInfo?.mentionedJid?.length && this.msg.contextInfo.mentionedJid || []
			},
			enumerable: true
		},
		name: {
			get() {
				return !nullish(this.pushName) && this.pushName || this.conn?.getName(this.sender)
			},
			enumerable: true
		},
		download: {
			value(opts) {
				var mtype = this.mediaType
				return this.conn?.downloadM(this.mediaMessage[mtype], mtype.replace(/message/i, ''), opts)
			},
			enumerable: true,
			configurable: true,
		},
		reply: {
			/**
			 * Reply to current message
			 * @param {String|Object} text
			 * @param {String|false} chatId
			 * @param {Object} options
			 */
			value(text, chatId, options) {
				return this.conn?.reply(chatId ? chatId : this.chat, text, this, options)
			}
		},
		replyHydrated: {
			/**
			 * Reply Hydrated to current message
			 * @param {String} text
			 * @param {String} footer
			 * @param {fs.PathLike} buffer
			 * @param {String|string[]} url
			 * @param {String|string[]} urlText
			 * @param {String|string[]} call
			 * @param {String|string[]} callText
			 * @param {String[][]} buttons
			 * @param {String|false} chatId
			 * @param {Object} options
			 */
			value(text, footer, buffer, url, urlText, call, callText, buttons, chatId, options) {
				return this.conn?.sendHydrated(chatId ? chatId : this.chat, text, footer, buffer, url, urlText, call, callText, buttons, this, options)
			},
			enumerable: true,
		},
		copy: {
			/**
			 * Copy current message
			 */
			value() {
				var M = proto.WebMessageInfo
				return smsg(this.conn, M.fromObject(M.toObject(this)))
			},
			enumerable:Sir, lanjut — ini sisa terakhir PART 2, nyambung persis dari `enumerable:` yang terpotong tadi sampai penutup file:

```javascript
 true
		},
		forward: {
			/**
			 * Forward current message
			 * @param {String} jid
			 * @param {Boolean} forceForward
			 * @param {Object} options
			 */
			value(jid, force = false, options) {
				return this.conn?.sendMessage(jid, {
					forward: this,
					force,
					...options
				}, {
					...options
				})
			},
			enumerable: true,
		},
		copyNForward: {
			/**
			 * Exact Forward current message
			 * @param {String} jid
			 * @param {Boolean|Number} forceForward
			 * @param {Object} options
			 */
			value(jid, forceForward = false, options) {
				return this.conn?.copyNForward(jid, this, forceForward, options)
			},
			enumerable: true,
		},
		cMod: {
			/**
			 * Modify current Message
			 * @param {String} jid
			 * @param {String} text
			 * @param {String} sender
			 * @param {Object} options
			 */
			value(jid, text = '', sender = this.sender, options = {}) {
				return this.conn?.cMod(jid, this, text, sender, options)
			},
			enumerable: true,
		},
		delete: {
			/**
			 * Delete current message
			 */
			value() {
				return this.conn?.sendMessage(this.chat, {
					delete: this.key
				})
			},
			enumerable: true,
		},
		react: {
			/**
			 * React to current message
			 * @param {String} text
			 */
			value(text) {
				return this.conn?.sendMessage(this.chat, {
					react: {
						text,
						key: this.key
					}
				})
			},
			enumerable: true,
		}
	})
}

export function logic(check, inp, out) {
	if (inp.length !== out.length) throw new Error('Input and Output must have same length')
	for (var i in inp)
		if (util.isDeepStrictEqual(check, inp[i])) return out[i]
	return null
}

export function protoType() {
	Buffer.prototype.toArrayBuffer = function toArrayBufferV2() {
		var ab = new ArrayBuffer(this.length)
		var view = new Uint8Array(ab)
		for (var i = 0; i < this.length; ++i) {
			view[i] = this[i]
		}
		return ab
	}
	/**
	 * @returns {ArrayBuffer}
	 */
	Buffer.prototype.toArrayBufferV2 = function toArrayBuffer() {
		return this.buffer.slice(this.byteOffset, this.byteOffset + this.byteLength)
	}
	/**
	 * @returns {Buffer}
	 */
	ArrayBuffer.prototype.toBuffer = function toBuffer() {
		return Buffer.from(new Uint8Array(this))
	}
	/**
	 * @returns {Promise<{ext: string, mime: string} | undefined>}
	 */
	Uint8Array.prototype.getFileType = ArrayBuffer.prototype.getFileType = Buffer.prototype.getFileType = async function getFileType() {
		return await fileTypeFromBuffer(this)
	}
	/**
	 * @returns {Boolean}
	 */
	String.prototype.isNumber = Number.prototype.isNumber = isNumber
	/**
	 * @returns {String}
	 */
	String.prototype.capitalize = function capitalize() {
		return this.charAt(0).toUpperCase() + this.slice(1, this.length)
	}
	/**
	 * @returns {String}
	 */
	String.prototype.capitalizeV2 = function capitalizeV2() {
		var str = this.split(' ')
		return str.map(v => v.capitalize()).join(' ')
	}
	String.prototype.decodeJid = function decodeJid() {
		if (/:\d+@/gi.test(this)) {
			var decode = jidDecode(this) || {}
			return (decode.user && decode.server && decode.user + '@' + decode.server || this).trim()
		} else return this.trim()
	}
	/**
	 * number must be milliseconds
	 * @returns {string}
	 */
	Number.prototype.toTimeString = function toTimeString() {
		// var milliseconds = this % 1000
		var seconds = Math.floor((this / 1000) % 60)
		var minutes = Math.floor((this / (60 * 1000)) % 60)
		var hours = Math.floor((this / (60 * 60 * 1000)) % 24)
		var days = Math.floor((this / (24 * 60 * 60 * 1000)))
		return (
			(days ? `${days} day(s) ` : '') +
			(hours ? `${hours} hour(s) ` : '') +
			(minutes ? `${minutes} minute(s) ` : '') +
			(seconds ? `${seconds} second(s)` : '')
		).trim()
	}
	Number.prototype.getRandom = String.prototype.getRandom = Array.prototype.getRandom = getRandom
}

function isNumber() {
	var int = parseInt(this)
	return typeof int === 'number' && !isNaN(int)
}

function getRandom() {
	if (Array.isArray(this) || this instanceof String) return this[Math.floor(Math.random() * this.length)]
	return Math.floor(Math.random() * this)
}

// `log` dipakai di getFile/sendFile (PART 1) — var di-hoist satu modul, aman dipanggil saat runtime
var log = console.log.bind(console)

/**
 * Null ??
 * @param {*} a
 * @returns
 */
function nullish(a) {
	return !(a !== null && a !== undefined)
}
