import path from 'path'
import { toAudio } from './converter.js'
import fetch, { Response } from 'node-fetch'
import PhoneNumber from 'awesome-phonenumber'
import fs from 'fs'
import util from 'util'
import { fileURLToPath } from 'url'
import Connection from './connection.js'
import { Readable } from 'stream'
import Helper from './helper.js'
import { fileTypeFromBuffer, fileTypeStream } from 'file-type'
import Jimp from 'jimp'

var __dirname = path.dirname(fileURLToPath(import.meta.url))

// FIX [1]: Namespace import, BUKAN destructure dari (await import(...)).default
// Di Baileys 7, (.default) TIDAK berisi proto, jidDecode, dll — jadi destructuring
// dari situ menghasilkan undefined (penyebab "jidDecode is not a function" dan
// "undefined (reading 'WebMessageInfo')"). Namespace import mengambil named
// exports dengan benar di semua build (CJS interop maupun ESM murni).
import * as Baileys from '@whiskeysockets/baileys'

var {
	proto,
	downloadContentFromMessage,
	areJidsSameUser,
	generateForwardMessageContent,
	generateWAMessageFromContent,
	generateWAMessageContent,
	extractMessageContent,
	getContentType
} = Baileys

// FIX [2]: jidDecode — kadang hilang dari named exports di Baileys 7 (dipindah
// ke WABinary atau dihapus). Ambil dari namespace/WABinary bila ada; kalau tidak,
// pakai implementasi lokal yang setara.
var jidDecode = Baileys.jidDecode || Baileys.WABinary?.jidDecode || function jidDecode(jid) {
	if (typeof jid !== 'string') return undefined
	var sepIndex = jid.indexOf('@')
	if (sepIndex < 0) return { user: jid, server: undefined }
	var user = jid.slice(0, sepIndex)
	var server = jid.slice(sepIndex + 1)
	var device
	var colonIndex = user.indexOf(':')
	if (colonIndex >= 0) {
		device = Number(user.slice(colonIndex + 1))
		user = user.slice(0, colonIndex)
	}
	return { user, server, device }
}

// FIX [3]: getExtension dari 'mime' v3+ tidak lagi di (.default) — ambil dari
// namespace, dengan tabel fallback kecil bila tetap tidak ada.
import * as mime from 'mime'
var MIME_FALLBACK = {
	'text/plain': 'txt',
	'text/html': 'html',
	'text/css': 'css',
	'application/json': 'json',
	'application/pdf': 'pdf',
	'application/zip': 'zip',
	'image/jpeg': 'jpg',
	'image/jpg': 'jpg',
	'image/png': 'png',
	'image/gif': 'gif',
	'image/webp': 'webp',
	'image/svg+xml': 'svg',
	'video/mp4': 'mp4',
	'video/3gpp': '3gp',
	'video/webm': 'webm',
	'audio/mpeg': 'mp3',
	'audio/mp4': 'm4a',
	'audio/ogg': 'ogg',
	'audio/opus': 'opus',
	'audio/wav': 'wav',
	'audio/webm': 'weba',
	'application/octet-stream': 'bin'
}
var getExtension = mime.getExtension || mime.default?.getExtension || ((type) => MIME_FALLBACK[String(type || '').split(';')[0].trim().toLowerCase()] || 'bin')

// log dipakai di getFile/sendFile/sendHydrated — dulu tidak didefinisikan (ReferenceError)
var log = console.log.bind(console)

// toReadable tidak lagi di-export @whiskeysockets/baileys — dibuat lokal
/**
 * @param {Buffer} buffer
 * @returns {Readable}
 */
function toReadable(buffer) {
	var readable = new Readable({ read() {} })
	readable.push(buffer)
	readable.push(null)
	return readable
}

/**
 * @param {import('./connection').Socket} conn
 * @param {{
 *	store: typeof import('./connection')['default']['store']
 *	logger: import('./connection.js').Logger
 * }} options
 */
export function HelperConnection(conn, { store, logger }) {
	var botUser = conn.user || {}

	/** @type {import('@whiskeysockets/baileys').WASocket} */
	var sock = Object.defineProperties(conn, {
		decodeJid: {
			value(jid) {
				if (!jid || typeof jid !== 'string') return (!nullish(jid) && jid) || null
				// @ts-ignore
				return jid?.decodeJid?.()
			}
		},
		logger: {
			value: {
				...logger,
				info: logger.info?.bind(logger),
				error: logger.error?.bind(logger),
				warn: logger.warn?.bind(logger),
				fatal: logger.fatal?.bind(logger),
				debug: logger.debug?.bind(logger),
				trace: logger.trace?.bind(logger)
			},
			enumerable: true,
			writable: true,
		},
		getFile: {
			/**
			 * getBuffer hehe
			 * @param {fs.PathLike} PATH
			 * @param {Boolean} saveToFile
			 * @returns {Promise<{
			 *	res: Response
			 *	filename?: string
			 *	data: Readable
			 *	toBuffer: () => Promise<Buffer>
			 *	clear: () => Promise<void>
			 * }>}
			 */
			async value(PATH, saveToFile = false) {
				var res,
					filename,
					/** @type {Readable | Buffer} */
					data
				if (Buffer.isBuffer(PATH) || Helper.isReadableStream(PATH)) data = PATH
				// Convert ArrayBuffer to buffer using prototype function
				else if (PATH instanceof ArrayBuffer) data = PATH.toBuffer()
				else if (/^data:.*?\/.*?;base64,/i.test(PATH)) data = Buffer.from(PATH.split(',')[1], 'base64')
				else if (/^https?:\/\//.test(PATH)) {
					res = await fetch(PATH)
					data = res.body
				} else if (fs.existsSync(PATH)) {
					filename = PATH
					data = fs.createReadStream(PATH)
				} else data = Buffer.alloc(0)

				var isStream = Helper.isReadableStream(data)
				if (!isStream || Buffer.isBuffer(data)) {
					if (!Buffer.isBuffer(data)) throw new TypeError('Converting buffer to stream, but data have type' + typeof data, data)
					data = toReadable(data)
					isStream = true
				}
				var streamWithType = await fileTypeStream(data)
				var iyh = {
					mime: 'text/plain',
					ext: 'txt'
				}
				filename = res ? res.headers ? res.headers.get("content-disposition") ? res.headers.get('content-disposition').split("filename=")[1]?.replaceAll(/(\")/g, "") ? res.headers.get('content-disposition').split("filename=")[1]?.replaceAll(/(\")/g, "") : Date.now() + '.' + streamWithType.fileType?.ext : Date.now() + '.' + streamWithType.fileType?.ext : Date.now() + '.' + streamWithType.fileType?.ext : Date.now() + '.' + streamWithType.fileType?.ext
				filename.includes('undefined') && res ? filename = Date.now() + '.' + (getExtension(res.headers.get('content-type')) ? getExtension(res.headers.get('content-type')) : 'txt') : filename.includes('undefined') ? filename = Date.now() + '.txt' : ""
				log(filename)
				if (data && saveToFile && !filename) {
					filename = path.join(__dirname, `../tmp/${Date.now()}`)
					await Helper.saveStreamToFile(data, filename)
				}
				res ? res : res = null
				return {
					res,
					headers: res?.headers,
					filename,
					...streamWithType.fileType ? {
						...streamWithType.fileType
					} : {
						...iyh
					},
					data: streamWithType,
					async toBuffer() {
						var buffers = []
						for await (var chunk of streamWithType) buffers.push(chunk)
						return Buffer.concat(buffers)
					},
					async clear() {
						streamWithType.destroy()
						if (filename) await fs.promises.unlink(filename)
					}
				}
			},
			enumerable: true,
			writable: true,
		},
		/** Resize Image
		 *
		 * @param {Buffer} Buffer (Only Image)
		 * @param {Numeric} Width
		 * @param {Numeric} Height
		 */
		resize: {
			async value(image, width, height) {
				var oyy = await Jimp.read(image)
				var kiyomasa = await oyy.resize(width, height).getBufferAsync(Jimp.MIME_JPEG)
				return kiyomasa
			}
		},
		genThumb: {
			async value(image, WIDTH = 300) {
				var jimp = await Jimp.read(image);
				var result = (await jimp
					.quality(100)
					.resize(WIDTH, Jimp.AUTO, Jimp.RESIZE_BILINEAR)
					.getBufferAsync(Jimp.MIME_JPEG)).toString('base64');
				return result
			}
		},
		/** Profile Image
		 *
		 * @param {Buffer} Buffer (Only Image)
		 */
		generateProfilePicture: {
			async value(buffer) {
				var jimp_1 = await Jimp.read(buffer);
				var resz = jimp_1.getWidth() > jimp_1.getHeight() ? jimp_1.resize(550, Jimp.AUTO) : jimp_1.resize(Jimp.AUTO, 650)
				return {
					img: await resz.getBufferAsync(Jimp.MIME_JPEG)
				}
			}
		},
		/**
		 * Send Payment
		 */
		sendPayment: {
			async value(jid, amount, currency, text = '', from, image, options) {
				var file = await conn.resize(image, 300, 150)
				var a = ["AED", "AFN", "ALL", "AMD", "ANG", "AOA", "ARS", "AUD", "AWG", "AZN", "BAM", "BBD", "BDT", "BGN", "BHD", "BIF", "BMD", "BND", "BOB", "BOV", "BRL", "BSD", "BTN", "BWP", "BYR", "BZD", "CAD", "CDF", "CHE", "CHF", "CHW", "CLF", "CLP", "CNY", "COP", "COU", "CRC", "CUC", "CUP", "CVE", "CZK", "DJF", "DKK", "DOP", "DZD", "EGP", "ERN", "ETB", "EUR", "FJD", "FKP", "GBP", "GEL", "GHS", "GIP", "GMD", "GNF", "GTQ", "GYD", "HKD", "HNL", "HRK", "HTG", "HUF", "IDR", "ILS", "INR", "IQD", "IRR", "ISK", "JMD", "JOD", "JPY", "KES", "KGS", "KHR", "KMF", "KPW", "KRW", "KWD", "KYD", "KZT", "LAK", "LBP", "LKR", "LRD", "LSL", "LTL", "LVL", "LYD", "MAD", "MDL", "MGA", "MKD", "MMK", "MNT", "MOP", "MRO", "MUR", "MVR", "MWK", "MXN", "MXV", "MYR", "MZN", "NAD", "NGN", "NIO", "NOK", "NPR", "NZD", "OMR", "PAB", "PEN", "PGK", "PHP", "PKR", "PLN", "PYG", "QAR", "RON", "RSD", "RUB", "RWF", "SAR", "SBD", "SCR", "SDG", "SEK", "SGD", "SHP", "SLL", "SOS", "SRD", "SSP", "STD", "SYP", "SZL", "THB", "TJS", "TMT", "TND", "TOP", "TRY", "TTD", "TWD", "TZS", "UAH", "UGX", "USD", "USN", "USS", "UYI", "UYU", "UZS", "VEF", "VND", "VUV", "WST", "XAF", "XAG", "XAU", "XBA", "XBB", "XBC", "XBD", "XCD", "XDR", "XFU", "XOF", "XPD", "XPF", "XPT", "XTS", "XXX", "YER", "ZAR", "ZMW"]
				var b = a[Math.floor(Math.random() * a.length)]
				var requestPaymentMessage = {
					amount: {
						currencyCode: currency || b,
						offset: 0,
						value: amount || 9.99
					},
					expiryTimestamp: 0,
					amount1000: (amount || 9.99) * 1000,
					currencyCodeIso4217: currency || b,
					requestFrom: from || '0@s.whatsapp.net',
					noteMessage: {
						extendedTextMessage: {
							text: text || 'Example Payment Message'
						}
					},
					background: !!image ? file : undefined
				};
				return conn.relayMessage(jid, {
					requestPaymentMessage
				}, {
					...options
				});
			}
		},
		/**
		 * Send Poll
		 */
		sendPoll: {
			async value(jid, name = '', optiPoll, options) {
				if (!Array.isArray(optiPoll[0]) && typeof optiPoll[0] === 'string') optiPoll = [optiPoll]
				if (!options) options = {}
				var pollMessage = {
					name: name,
					options: optiPoll.map(btn => ({
						optionName: !nullish(btn[0]) && btn[0] || ''
					})),
					selectableOptionsCount: 1
				}
				return conn.relayMessage(jid, {
					pollCreationMessage: pollMessage
				}, {
					...options
				});
			}
		},
		/**
		 * Update Profile Picture
		 */
		updateProfilePicture: {
			async value(jid, buffer) {
				var { img } = await conn.generateProfilePicture(buffer)
				await conn.query({
					tag: 'iq',
					attrs: {
						target: jid,
						to: 's.whatsapp.net',
						type: 'set',
						xmlns: 'w:profile:picture'
					},
					content: [{
						tag: 'picture',
						attrs: {
							type: 'image'
						},
						content: img
					}]
				})
			}
		},
		/**
		 * Update Profile Status
		 */
		updateProfileStatus: {
			async value(status) {
				return conn.query({
					tag: 'iq',
					attrs: {
						to: 's.whatsapp.net',
						type: 'set',
						xmlns: 'status',
					},
					content: [{
						tag: 'status',
						attrs: {},
						content: Buffer.from(status, 'utf-8')
					}]
				})
			}
		},
		sendFile: {
			/**
			 * Send Media/File with Automatic Type Specifier
			 * @param {String} jid
			 * @param {String|Buffer} path
			 * @param {String} filename
			 * @param {String} caption
			 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} quoted
			 * @param {Boolean} ptt
			 * @param {Object} options
			 */
			async value(jid, path, filename = '', caption = '', quoted, ptt = false, options = {}) {
				var file = await conn.getFile(path)
				var mtype = '',
					stream = file.data,
					mimetype = options.mimetype || file.mime,
					toBuffer = file.toBuffer,
					convert
				var opt = {}

				if (quoted) opt.quoted = quoted
				if (file.ext === 'txt') options.asDocument = true
				log({
					type: file
				})
				if (file.res !== null) {
					mimetype = file.res.headers.get('content-type')
				} else {
					mimetype = options.mimetype || file.mime
				}
				if (/webp/.test(file.mime) || (/image/.test(file.mime) && options.asSticker)) mtype = 'sticker'
				else if (/image/.test(file.mime) || (/webp/.test(file.mime) && options.asImage)) mtype = 'image'
				else if (/video/.test(file.mime)) mtype = 'video'
				else if (/audio/.test(file.mime))(
					convert = ptt ? await toAudio(stream, file.ext) : false,
					convert ? stream = convert.data : convert = false,
					convert ? toBuffer = convert.toBuffer : convert = false,
					mtype = 'audio',
					mimetype = ptt ? 'audio/ogg; codecs=opus' : mimetype
				)
				else mtype = 'document'
				if (options.asDocument) mtype = 'document'

				delete options.asSticker
				delete options.asLocation
				delete options.asVideo
				delete options.asDocument
				delete options.asImage
				var message = {
					...options,
					caption,
					ptt,
					[mtype]: {
						stream
					},
					mimetype,
					fileName: filename || file.filename
				}
				log({
					mimetype
				})
				var error = false
				try {
					if (options.asPtv && mtype == 'video') {
						var msg = await generateWAMessageContent({
							video: await toBuffer()
						}, {
							upload: conn.waUploadToServer
						})
						return await conn.relayMessage(jid, {
							ptvMessage: msg.videoMessage
						}, {
							quoted,
							...options
						})
					} else {
						return await conn.sendMessage(jid, message, {
							...opt,
							...options
						})
					}
				} catch (e) {
					console.error(e)
					return await conn.sendMessage(jid, {
							...message,
							[mtype]: await toBuffer()
						}, {
							...opt,
							...options
						})
						.catch(e => (error = e))
				} finally {
					file.clear()
					if (convert) convert.clear()
					if (error) throw error
				}
			},
			enumerable: true,
			writable: true,
		},
		sendContact: {
			/**
			 * Send Contact
			 * @param {String} jid
			 * @param {String[][]|String[]} data
			 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} quoted
			 * @param {Object} options
			 */
			async value(jid, data, quoted, options) {
				if (!Array.isArray(data[0]) && typeof data[0] === 'string') data = [data]
				var contacts = []
				for (var [number, name] of data) {
					number = number.replace(/[^0-9]/g, '')
					var njid = number + '@s.whatsapp.net'
					var biz = await conn.getBusinessProfile(njid).catch(_ => null) || {}
					var vcard = `
BEGIN:VCARD
VERSION:3.0
N:;${name.replace(/\n/g, '\\n')};;;
FN:${name.replace(/\n/g, '\\n')}
TEL;type=CELL;type=VOICE;waid=${number}:${PhoneNumber('+' + number).getNumber('international')}${biz.description ? `
X-WA-BIZ-NAME:${(store.getContact(njid)?.vname || conn.getName(njid) || name).replace(/\n/, '\\n')}
X-WA-BIZ-DESCRIPTION:${biz.description.replace(/\n/g, '\\n')}
`.trim() : ''}
END:VCARD
`.trim()
					contacts.push({
						vcard,
						displayName: name
					})

				}
				return await conn.sendMessage(jid, {
					...options,
					contacts: {
						...options,
						displayName: (contacts.length >= 2 ? `${contacts.length} kontak` : contacts[0].displayName) || null,
						contacts,
					}
				}, {
					quoted,
					...options
				})
			},
			enumerable: true,
			writable: true,
		},
		reply: {
			/**
			 * Reply to a message
			 * @param {String} jid
			 * @param {String|Buffer} text
			 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} quoted
			 * @param {Object} options
			 */
			value(jid, text = '', quoted, options) {
				return Buffer.isBuffer(text) ? conn.sendFile(jid, text, 'file', '', quoted, false, options) : typeof text == "object" ? conn.sendMessage(jid, {
					...options,
					text: JSON.stringify(text, null, 2)
				}, {
					quoted,
					...options
				}) : conn.sendMessage(jid, {
					...options,
					text
				}, {
					quoted,
					...options
				})
			},
			writable: true,
		},
		editMessage: {
			value(jid, key, text = "", quoted, options) {
				return conn.relayMessage(jid, {
					protocolMessage: {
						key,
						type: 14,
						editedMessage: {
							conversation: text
						}
					}
				}, {
					quoted,
					...options
				})
			},
			writable: true,
		},
		sendButton: {
			/**
			 * send Button
			 * @param {String} jid
			 * @param {String} text
			 * @param {String} footer
			 * @param {Buffer} buffer
			 * @param {String[] | String[][]} buttons
			 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} quoted
			 * @param {Object} options
			 */
			async value(jid, text = '', footer = '', buffer, buttons, quoted, options) {
				var file,
					toBuffer
				if (Array.isArray(buffer))(
					options = quoted,
					quoted = buttons,
					buttons = buffer,
					buffer = null
				)
				else if (buffer) {
					try {
						file = await conn.getFile(buffer)
						buffer = file.data
						toBuffer = file.toBuffer
					} catch (e) {
						console.error(e)
						file = buffer = null
					}
				}
				if (!Array.isArray(buttons[0]) && typeof buttons[0] === 'string') buttons = [buttons]
				if (!options) options = {}
				var message = {
					...options,
					[buffer ? 'caption' : 'text']: text || '',
					footer,
					buttons: buttons.map(btn => ({
						buttonId: !nullish(btn[1]) && btn[1] || !nullish(btn[0]) && btn[0] || '',
						buttonText: {
							displayText: !nullish(btn[0]) && btn[0] || !nullish(btn[1]) && btn[1] || ''
						}
					})),
					...(buffer && file ?
						options.asLocation && /image/.test(file.mime) ? {
							location: {
								...options,
								jpegThumbnail: await conn.resize(await toBuffer(), 300, 150)
							}
						} : {
							[/video/.test(file.mime) ? 'video' : /image/.test(file.mime) ? 'image' : 'document']: {
								stream: buffer
							},
							mimetype: file.mime
						} : {})
				}

				var error = false
				try {
					return await conn.sendMessage(jid, message, {
						quoted,
						upload: conn.waUploadToServer,
						...options
					})
				} catch (e) {
					console.error(error = e)
				} finally {
					if (file) file.clear()
					if (error) throw error
				}
			},
			enumerable: true,
			writable: true,
		},
		sendHydrated: {
			/**
			 *
			 * @param {String} jid
			 * @param {String} text
			 * @param {String} footer
			 * @param {fs.PathLike} buffer
			 * @param {String|string[]} url
			 * @param {String|string[]} urlText
			 * @param {String|string[]} call
			 * @param {String|string[]} callText
			 * @param {String[][]} buttons
			 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} quoted
			 * @param {Object} options
			 */
			async value(jid, text = '', footer = '', buffer, url, urlText, call, callText, buttons, quoted, options) {
				var file,
					toBuffer
				if (buffer) {
					try {
						file = await conn.getFile(buffer)
						buffer = file.data
						toBuffer = file.toBuffer
					} catch (e) {
						console.error(e)
						file = buffer = null
					}
				}
				if (!options) options = {}
				var templateButtons = []
				if (url || urlText) {
					if (!Array.isArray(url)) url = [url]
					if (!Array.isArray(urlText)) urlText = [urlText]
					templateButtons.push(...(
						url.map((v, i) => [v, urlText[i]])
						.map(([url, urlText], i) => ({
							index: templateButtons.length + i + 1,
							urlButton: {
								displayText: !nullish(urlText) && urlText || !nullish(url) && url || '',
								url: !nullish(url) && url || !nullish(urlText) && urlText || ''
							}
						})) || []
					))
				}
				if (call || callText) {
					if (!Array.isArray(call)) call = [call]
					if (!Array.isArray(callText)) callText = [callText]
					templateButtons.push(...(
						call.map((v, i) => [v, callText[i]])
						.map(([call, callText], i) => ({
							index: templateButtons.length + i + 1,
							callButton: {
								displayText: !nullish(callText) && callText || !nullish(call) && call || '',
								phoneNumber: !nullish(call) && call || !nullish(callText) && callText || ''
							}
						})) || []
					))
				}
				if (buttons && buttons.length) {
					if (!Array.isArray(buttons[0])) buttons = [buttons]
					templateButtons.push(...(
						buttons.map(([text, id], index) => ({
							index: templateButtons.length + index + 1,
							quickReplyButton: {
								displayText: !nullish(text) && text || !nullish(id) && id || '',
								id: !nullish(id) && id || !nullish(text) && text || ''
							}
						})) || []
					))
				}
				if (options.asLocation && file && /image/.test(file.mime)) {
					var b = generateWAMessageFromContent(jid, proto.Message.fromObject({
						templateMessage: {
							hydratedTemplate: {
								locationMessage: {
									jpegThumbnail: await conn.resize(await toBuffer(), 300, 150)
								},
								hydratedContentText: text || '',
								hydratedFooterText: footer,
								...options,
								hydratedButtons: templateButtons
							}
						}
					}), {
						userJid: conn.user.jid,
						quoted: quoted,
						ephemeralExpiration: 86400,
						...options
					})
					return await conn.relayMessage(jid, b.message, {
						messageId: b.key.id
					})
				} else {
					var mimetype = options.mimetype || (file ? (file.res ? file.res.headers.get('content-type') : file.mime) : null)
					var message = {
						...options,
						[buffer ? 'caption' : 'text']: text || '',
						footer,
						templateButtons,
						...(buffer && file ? {
							[/video/.test(file.mime) ? 'video' : /image/.test(file.mime) ? 'image' : 'document']: {
								stream: buffer
							},
							mimetype: file.mime
						} : {})
					}
					if (message.document) {
						message = Object.assign(message, {
							mimetype,
							fileName: file?.filename || 'file',
							fileLength: 50000,
							pageCount: 7000
						})
					}
					log(message)
					var error = false
					try {
						return await conn.sendMessage(jid, message, {
							quoted,
							upload: conn.waUploadToServer,
							...options
						})
					} catch (e) {
						error = e
						console.error(e)
					} finally {
						if (file) file.clear()
						if (error) throw error
					}
				}
			},
			enumerable: true,
			writable: true,
		},
		sendList: {
			async value(jid, title, text, footer, buttonText, listSections, quoted, options) {
				if (!options) options = {}
				// send a list message!
				var sections = listSections.map(([title, rows]) => ({
					title: !nullish(title) && title || '',
					rows: rows.map(([rowTitle, rowId, description]) => ({
						title: !nullish(rowTitle) && rowTitle || !nullish(rowId) && rowId || '',
						rowId: !nullish(rowId) && rowId || !nullish(rowTitle) && rowTitle || '',
						description: !nullish(description) && description || ''
					}))
				}))
				var listMessage = {
					text,
					footer,
					title,
					buttonText,
					sections
				}
				return conn.sendMessage(jid, listMessage, {
					quoted,
					upload: conn.waUploadToServer,
					...options
				})
			}
		},
		cMod: {
			/**
			 * cMod
			 * @param {String} jid
			 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} message
			 * @param {String} text
			 * @param {String} sender
			 * @param {*} options
			 * @returns
			 */
			value(jid, message, text = '', sender = conn.user.jid, options = {}) {
				if (options.mentions && !Array.isArray(options.mentions)) options.mentions = [options.mentions]
				var copy = message.toJSON()
				delete copy.message.messageContextInfo
				delete copy.message.senderKeyDistributionMessage
				var mtype = Object.keys(copy.message)[0]
				var msg = copy.message
				var content = msg[mtype]
				if (typeof content === 'string') msg[mtype] = text || content
				else if (content.caption) content.caption = text || content.caption
				else if (content.text) content.text = text || content.text
				if (typeof content !== 'string') {
					msg[mtype] = {
						...content,
						...options
					}
					msg[mtype].contextInfo = {
						...(content.contextInfo || {}),
						mentionedJid: options.mentions || content.contextInfo?.mentionedJid || []
					}
				}
				if (copy.participant) sender = copy.participant = sender || copy.participant
				else if (copy.key.participant) sender = copy.key.participant = sender || copy.key.participant
				if (copy.key.remoteJid.includes('@s.whatsapp.net')) sender = sender || copy.key.remoteJid
				else if (copy.key.remoteJid.includes('@broadcast')) sender = sender || copy.key.remoteJid
				copy.key.remoteJid = jid
				copy.key.fromMe = areJidsSameUser(sender, conn.user.id) || false
				return proto.WebMessageInfo.fromObject(copy)
			},
			enumerable: true,
			writable: true,
		},
		copyNForward: {
			/**
			 * Exact Copy Forward
			 * @param {String} jid
			 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} message
			 * @param {Boolean|Number} forwardingScore
			 * @param {Object} options
			 */
			async value(jid, message, forwardingScore = true, options = {}) {
				var vtype
				if (options.readViewOnce && message.message.viewOnceMessage?.message) {
					vtype = Object.keys(message.message.viewOnceMessage.message)[0]
					delete message.message.viewOnceMessage.message[vtype].viewOnce
					message.message = proto.Message.fromObject(
						JSON.parse(JSON.stringify(message.message.viewOnceMessage.message))
					)
					message.message[vtype].contextInfo = message.message.viewOnceMessage.contextInfo
				}
				var mtype = getContentType(message.message)
				var m = generateForwardMessageContent(message, !!forwardingScore)
				var ctype = getContentType(m)
				if (forwardingScore && typeof forwardingScore === 'number' && forwardingScore > 1) m[ctype].contextInfo.forwardingScore += forwardingScore
				m[ctype].contextInfo = {
					...(message.message[mtype].contextInfo || {}),
					...(m[ctype].contextInfo || {})
				}
				m = generateWAMessageFromContent(jid, m, {
					...options,
					userJid: conn.user.jid
				})
				await conn.relayMessage(jid, m.message, {
					messageId: m.key.id,
					additionalAttributes: {
						...options
					}
				})
				return m
			},
			enumerable: true,
			writable: true,
		},
		fakeReply: {
			/**
			 * Fake Replies
			 * @param {String} jid
			 * @param {String|Object} text
			 * @param {String} fakeJid
			 * @param {String} fakeText
			 * @param {String} fakeGroupJid
			 * @param {String} options
			 */
			value(jid, text = '', fakeJid = this.user.jid, fakeText = '', fakeGroupJid, options) {
				return conn.reply(jid, text, {
					key: {
						fromMe: areJidsSameUser(fakeJid, conn.user.id),
						participant: fakeJid,
						...(fakeGroupJid ? {
							remoteJid: fakeGroupJid
						} : {})
					},
					message: {
						conversation: fakeText
					},
					...options
				})
			},
			writable: true,
		},
		downloadM: {
			/**
			 * Download media message
			 * @param {Object} m
			 * @param {String} type
			 * @param {{
			 *	saveToFile?: fs.PathLike | fs.promises.FileHandle;
			 *	asStream?: boolean
			 * }} opts
			 * @returns {Promise<fs.PathLike | fs.promises.FileHandle | Buffer>} the return will string, which is a filename if `opts.saveToFile` is `'true'`
			 */
			async value(m, type, opts) {
				var filename
				if (!m || !(m.url || m.directPath)) return Buffer.alloc(0)
				var stream = await downloadContentFromMessage(m, type)
				if (opts.asStream) {
					// TODO: Support return as stream
					// return stream
				}
				// Use push to fix performance issue
				var buffers = []
				for await (var chunk of stream) buffers.push(chunk)
				buffers = Buffer.concat(buffers)

				// Destroy the stream
				stream.destroy()

				// If saveToFile is true, call getFile function to save file and then get filename
				if (opts.saveToFile)({
					filename
				} = await conn.getFile(buffers, true))
				return opts.saveToFile && fs.existsSync(filename) ? filename : buffers

			},
			enumerable: true,
			writable: true,
		},
		parseMention: {
			/**
			 * Parses string into mentionedJid(s)
			 * @param {String} text
			 * @returns {Array<String>}
			 */
			value(text = '') {
				return [...text.matchAll(/@([0-9]{5,16}|0)/g)].map(v => v[1] + '@s.whatsapp.net')
			},
			enumerable: true,
			writable: true,
		},
		getName: {
			/**
			 * Get name from jid
			 * @param {String} jid
			 * @param {Boolean} withoutContact
			 */
			value(jid = '', withoutContact = false) {
				jid = conn.decodeJid(jid)
				withoutContact = conn.withoutContact || withoutContact
				var v
				if (jid.endsWith('@g.us')) return (async () => {
					v = await store.fetchGroupMetadata(jid, conn.groupMetadata) || {}
					return (v.name || v.subject || PhoneNumber('+' + jid.replace('@s.whatsapp.net', '')).getNumber('international'))
				})()

				else v = jid === '0@s.whatsapp.net' ? {
						jid,
						vname: 'WhatsApp'
					} : areJidsSameUser(jid, conn.user?.id || '') ?
					conn.user :
					(store.getContact(jid) || {})
				return (withoutContact ? '' : v.name) || v.subject || v.vname || v.notify || v.verifiedName || PhoneNumber('+' + jid.replace('@s.whatsapp.net', '')).getNumber('international')
			},
			enumerable: true,
			writable: true,
		},
		loadMessage: {
			/**
			 *
			 * @param {String} messageID
			 * @returns {import('@whiskeysockets/baileys').proto.WebMessageInfo}
			 */
			value(jid, id) {
				if (!jid && !id) return null
				// if only 1 argument is passed, it is assumed to be a message id not a jid
				if (jid && !id)[id, jid] = [jid, null]
				return jid && id ? store.loadMessage(jid, id) : store.loadMessage(id)
			},
			enumerable: true,
			writable: true,
		},
		sendGroupV4Invite: {
			/**
			 * sendGroupV4Invite
			 * @param {String} jid
			 * @param {*} participant
			 * @param {String} inviteCode
			 * @param {Number} inviteExpiration
			 * @param {String} groupName
			 * @param {String} caption
			 * @param {Buffer} jpegThumbnail
			 * @param {*} options
			 */
			async value(jid, participant, inviteCode, inviteExpiration, groupName = 'unknown subject', caption = 'Invitation to join my WhatsApp group', jpegThumbnail, options = {}) {
				var message = generateWAMessageFromContent(participant, {
					groupInviteMessage: {
						groupJid: jid,
						inviteCode,
						groupName: (groupName ? groupName : await conn.getName(jid)) || null,
						jpegThumbnail: Buffer.isBuffer(jpegThumbnail) ? jpegThumbnail.toString('base64') : null,
						caption,
						groupType: 1,
						inviteExpiration: parseInt(inviteExpiration) || +new Date(new Date + (3 * 86400000))
					}
				}, {
					userJid: conn.user.jid,
					quoted: null
				})
				await conn.relayMessage(participant, message.message, {
					messageId: message.key.id,
					additionalAttributes: {
						...options
					}
				})
				return message
			},
			enumerable: true,
			writable: true,
		},

		serializeM: {
			/**
			 * Serialize Message, so it easier to manipulate
			 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} m
			 */
			value(m) {
				return smsg(conn, m)
			},
			writable: true,
		},
		user: {
			get() {
				Object.assign(botUser, conn.authState.creds.me || {})
				return {
					...botUser,
					jid: botUser.id?.decodeJid?.() || botUser.id,
				}
			},
			set(value) {
				Object.assign(botUser, value)
			},
			enumerable: true,
			configurable: true,
		}
	})

	return sock
}

/**
 * Serialize Message
 * @param {ReturnType<typeof makeWASocket>} conn
 * @param {import('@whiskeysockets/baileys').proto.WebMessageInfo} m
 * @param {Boolean} hasParent
 */
export function smsg(conn, m, hasParent) {
	if (!m) return m
	// FIX [4]: proto guard — bila proto tidak termuat (import salah), jangan crash
	// dengan "undefined (reading 'WebMessageInfo')"; lempar error yang jelas.
	if (!proto || !proto.WebMessageInfo) throw new Error('[smsg] proto.WebMessageInfo tidak termuat — cek import @whiskeysockets/baileys di lib/simple.js')
	/**
	 * @type {import('@whiskeysockets/baileys').proto.WebMessageInfo}
	 */
	var M = proto.WebMessageInfo
	m = M.fromObject(m)
	Object.defineProperty(m, 'conn', {
		enumerable: false,
		writable: true,
		value: conn
	})
	var protocolMessageKey
	if (m.message) {
		if (m.mtype == 'protocolMessage' && m.msg.key) {
			protocolMessageKey = m.msg.key
			if (protocolMessageKey == 'status@broadcast') protocolMessageKey.remoteJid = m.chat
			if (!protocolMessageKey.participant || protocolMessageKey.participant == 'status_me') protocolMessageKey.participant = m.sender
			protocolMessageKey.fromMe = areJidsSameUser(protocolMessageKey.participant, conn.user.id)
			if (!protocolMessageKey.fromMe && areJidsSameUser(protocolMessageKey.remoteJid, conn.user.id)) protocolMessageKey.remoteJid = m.sender
		}
		if (m.quoted)
			if (!m.quoted.mediaMessage) delete m.quoted.download
	}
	if (!m.mediaMessage) delete m.download

	try {
		if (protocolMessageKey && m.mtype == 'protocolMessage') conn.ev.emit('messages.delete', {
			keys: [protocolMessageKey]
		})
	} catch (e) {
		console.error(e)
	}
	return m
}

// https://github.com/Nurutomo/wabot-aq/issues/490
var MediaType = ['imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage', 'documentMessage']
export function serialize() {
	// FIX [5]: proto guard di serialize() — penyebab asli "undefined (reading
	// 'WebMessageInfo')" saat file di-load sebelum proto siap.
	if (!proto || !proto.WebMessageInfo) throw new Error('[serialize] proto```js
.WebMessageInfo tidak termuat — cek import @whiskeysockets/baileys di lib/simple.js')
	return Object.defineProperties(proto.WebMessageInfo.prototype, {
		conn: {
			value: undefined,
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
						senderKeyDistributionMessage !== 'status@broadcast'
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
				return this.conn?.decodeJid(this.key?.fromMe && this.conn?.user?.id || this.participant || this.key.participant || this.chat || '')
			},
			enumerable: true
		},
		fromMe: {
			get() {
				return this.key?.fromMe || areJidsSameUser(this.conn?.user?.id, this.sender) || false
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
				 * @type {ReturnType<typeof serialize>}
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
							return areJidsSameUser(this.sender, self.conn?.user?.jid)
						},
						enumerable: true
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
					download: {
						value(saveToFile = false) {
							var mtype = this.mediaType
							return self.conn?.downloadM(this.mediaMessage[mtype], mtype.replace(/message/i, ''), {
								saveToFile
							})
						},
						enumerable: true,
						configurable: true
					},
					copy: {
						value() {
							var M = proto.WebMessageInfo
							return smsg(self.conn, M.fromObject(M.toObject(this)))
						},
						enumerable: true,
						configurable: true
					},
					forward: {
						value(jid, forceForward = false, options) {
							return self.conn?.copyNForward(jid, this, forceForward, options)
						},
						enumerable: true,
						configurable: true
					},
					cMod: {
						value(jid, text = '', sender = this.sender, options = {}) {
							return self.conn?.cMod(jid, this, text, sender, options)
						},
						enumerable: true,
						configurable: true
					},
					delete: {
						value() {
							return self.conn?.sendMessage(this.chat, {
								delete: {
									remoteJid: this.chat,
									fromMe: false,
									id: this.id,
									participant: this.sender
								}
							})
						},
						enumerable: true,
						configurable: true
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
				var message = this.msg
				var text = (typeof message === 'string' ? message : message?.text) || message?.caption || message?.contentText || ''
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
			value(saveToFile = false) {
				var mtype = this.mediaType
				return this.conn?.downloadM(this.mediaMessage[mtype], mtype.replace(/message/i, ''), {
					saveToFile
				})
			},
			enumerable: true,
			configurable: true,
		},
		copy: {
			value() {
				var M = proto.WebMessageInfo
				return smsg(this.conn, M.fromObject(M.toObject(this)))
			},
			enumerable: true,
			configurable: true
		},
		forward: {
			value(jid, forceForward = false, options = {}) {
				return this.conn?.copyNForward(jid, this, forceForward, options)
			},
			enumerable: true,
			configurable: true
		},
		cMod: {
			value(jid, text = '', sender = this.sender, options = {}) {
				return this.conn?.cMod(jid, this, text, sender, options)
			},
			enumerable: true,
			configurable: true
		},
		getQuotedObj: {
			value() {
				if (!this.quoted?.id) return null
				var q = proto.WebMessageInfo.fromObject(this.conn?.loadMessage(this.quoted.chat, this.quoted.id) || this.conn?.loadMessage(this.quoted.id) || {})
				return smsg(this.conn, q)
			},
			enumerable: true,
			configurable: true
		},
		getQuotedMessage: {
			get() {
				return this.getQuotedObj
			}
		},
		delete: {
			value() {
				return this.conn?.sendMessage(this.chat, {
					delete: this.key
				})
			},
			enumerable: true,
			configurable: true
		},
		react: {
			value(text) {
				return this.conn?.sendMessage(this.chat, {
					react: {
						text,
						key: this.key
					}
				})
			},
			enumerable: true,
			configurable: true
		}
	})
}

// decodeJid untuk string JID — dipakai di banyak getter di atas.
// FIX [6]: pakai jidDecode lokal/hasil import, bukan dari (.default)
String.prototype.decodeJid = function decodeJid() {
	if (/:\d+@/gi.test(this)) {
		var decode = jidDecode(this) || {}
		return (decode.user && decode.server && decode.user + '@' + decode.server || this).trim()
	} else return this.trim()
}

/**
 * @param  {...any} args
 * @returns
 */
export function nullish(args) {
	return !(args !== null && args !== undefined)
}

// Hot reload: pantau perubahan file ini (pakai fs.* karena watchFile
// tidak di-import terpisah di bagian atas file)
var file = fileURLToPath(import.meta.url)
fs.watchFile(file, () => {
	fs.unwatchFile(file)
	console.log("Update 'lib/simple.js'")
	Connection.store.reload()
})
