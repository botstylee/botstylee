// @ts-check
import * as ws from 'ws';
import path from 'path';
import storeSystem from './store.js';
import Helper from './helper.js';
import {
	HelperConnection
} from './simple.js';
import importFile from './import.js';
import db, {
	loadDatabase
} from './database.js';
import single2multi from './single2multi.js';
import P from 'pino';
import pretty from 'pino-pretty';
import inquery from 'inquirer';
import qrcode from 'qrcode-terminal';
import NodeCache from '@cacheable/node-cache';
import { Boom } from '@hapi/boom';

var stream = pretty({
	colorize: true
});

var {
	default: makeWASocket,
	DisconnectReason,
	fetchLatestWaWebVersion,
	makeCacheableSignalKeyStore,
	Browsers
} = await import('@whiskeysockets/baileys');

var authFolder = storeSystem.fixFileName(`${Helper.opts._[0] || ''}sessions`);
var authFile = `${Helper.opts._[0] || 'session'}.data.json`;

var [
	isCredsExist,
	isAuthSingleFileExist,
	authState
] = await Promise.all([
	Helper.checkFileExists(authFolder + '/creds.json'),
	Helper.checkFileExists(authFile),
	storeSystem.useMultiFileAuthState(authFolder)
]);

var store = storeSystem.makeInMemoryStore();

// Convert single auth to multi auth
if (Helper.opts['singleauth'] || Helper.opts['singleauthstate']) {
	if (!isCredsExist && isAuthSingleFileExist) {
		console.debug('- singleauth -', 'creds.json not found', 'compiling singleauth to multiauth...');
		await single2multi(authFile, authFolder, authState);
		console.debug('- singleauth -', 'compiled successfully');
		authState = await storeSystem.useMultiFileAuthState(authFolder);
	} else if (!isAuthSingleFileExist) console.error('- singleauth -', 'singleauth file not found');
}

var storeFile = `${Helper.opts._[0] || 'data'}.store.json`;
store.readFromFile(storeFile);

// Logger — dari Baileys resmi (src/Utils/logger.ts)
var logger = P({
	timestamp: () => `,"time":"${new Date().toJSON()}"`,
	level: Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone'] ? 'silent' : 'info'
}, stream).child({
	class: 'baileys'
});

// Cache untuk retry pesan yang gagal terkirim (wajib ada di 6.x biar retry tidak double)
var msgRetryCounterCache = new NodeCache();

// Ambil versi WhatsApp Web terbaru, dengan fallback kalau fetch gagal
async function getWaWebVersion() {
	try {
		var { version } = await fetchLatestWaWebVersion();
		return version;
	} catch (e) {
		console.error('- connection -', 'gagal fetch versi WA Web, pakai fallback', e);
		return [2, 3000, 1015901307];
	}
}

/**
 * Opsi pairing via nomor HP.
 * Di 6.x, printQRInTerminal SUDAH DIHAPUS — QR sekarang datang lewat event
 * connection.update dan harus dirender manual (lihat connectionUpdate di bawah).
 */
var usePairingCode = !!(Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone']);

/** @type {import('@whiskeysockets/baileys').UserFacingSocketConfig} */
var connectionOptions = {
	auth: {
		creds: authState.state.creds,
		// makeCacheableSignalKeyStore = fix umum untuk error "Bad MAC" / "session error"
		keys: makeCacheableSignalKeyStore(authState.state.keys, logger)
	},
	logger,
	msgRetryCounterCache,
	// generateHighQualityLinkPreview dimatikan supaya kirim pesan lebih cepat & hemat
	generateHighQualityLinkPreview: false,
	markOnlineOnConnect: true,
	syncFullHistory: false,
	keepAliveIntervalMs: 30000,
	// getMessage dipakai saat retry — ambil dari store kalau ada
	getMessage: async (key) => {
		try {
			if (store) {
				var msg = await store.loadMessage(key.remoteJid, key.id);
				return msg?.message || undefined;
			}
		} catch {}
		return undefined;
	},
	browser: Browsers.ubuntu('Chrome'),
	patchMessageBeforeSending: (message) => {
		var requiresPatch = !!(
			message.buttonsMessage ||
			message.templateMessage ||
			message.listMessage ||
			message.interactiveMessage
		);
		if (requiresPatch) {
			message = {
				viewOnceMessage: {
					message: {
						messageContextInfo: {
							deviceListMetadataVersion: 2,
							deviceListMetadata: {},
						},
						...message,
					},
				},
			};
		}
		return message;
	}
};

/**
 * @typedef {{
 *  handler?: typeof import('../handler').handler;
 *  participantsUpdate?: typeof import('../handler').participantsUpdate;
 *  groupsUpdate?: typeof import('../handler').groupsUpdate;
 *  onDelete?: typeof import('../handler').deleteUpdate;
 *  connectionUpdate?: typeof connectionUpdate;
 *  credsUpdate?: () => void
 * }} EventHandlers
 * @typedef {Required<import('@whiskeysockets/baileys').UserFacingSocketConfig>['logger']} Logger
 * @typedef {ReturnType<typeof makeWASocket> & EventHandlers & {
 *  isInit?: boolean;
 *  isReloadInit?: boolean;
 *  msgqueque?: import('./queque').default;
 *  logger?: Logger
 * }} Socket
 */

var askForNumber = {
	type: 'input',
	name: 'number',
	message: 'Please enter your mobile phone number: ',
	validate: value => {
		let regex = /^[-+\d\s]+$/;
		let pass = regex.test(value);
		if (pass) {
			return true;
		}
		return 'Please enter a valid phone number...\nexample: +62 811-1111-1111 or 6281111111111';
	}
};

/** @type {Map<string, Socket>} */
var conns = new Map();

/**
 * @param {Socket?} oldSocket
 * @param {{
 *  handler?: typeof import('../handler');
 *  isChild?: boolean;
 *  connectionOptions?: Partial<import('@whiskeysockets/baileys').UserFacingSocketConfig>;
 *  store: typeof store
 * }} opts
 */
async function start(oldSocket = null, opts = { store }) {
	/** @type {Socket} */
	var conn = makeWASocket({
		...connectionOptions,
		...opts.connectionOptions,
		auth: {
			creds: authState.state.creds,
			keys: makeCacheableSignalKeyStore(authState.state.keys, logger)
		},
		version: await getWaWebVersion()
	});

	console.clear();

	// Pairing code hanya diminta kalau BELUM pernah login (creds.registered false)
	if (usePairingCode && !conn.authState.creds.registered) {
		var inq = await inquery.prompt(askForNumber);
		var phoneNumber = inq.number.replace(/[^0-9]/g, '');
		try {
			var code = await conn.requestPairingCode(phoneNumber);
			// Format XXXX-XXXX biar gampang dibaca
			console.log('use this code in your whatsapp: ' + (code?.match(/.{1,4}/g)?.join('-') || code));
		} catch (e) {
			console.error('- connection -', 'gagal request pairing code:', e);
		}
	}

	HelperConnection(conn, {
		store: opts.store,
		logger
	});

	if (oldSocket) {
		conn.isInit = oldSocket.isInit;
		conn.isReloadInit = oldSocket.isReloadInit;
	}
	if (conn.isInit == null) {
		conn.isInit = false;
		conn.isReloadInit = true;
	}

	store.bind(conn.ev, {
		groupMetadata: conn.groupMetadata
	});
	await reload(conn, false, opts).then((success) => console.log('- bind handler event -', success));

	return conn;
}

var OldHandler = null;

/**
 * @param {Socket} conn
 * @param {boolean} restartConnection
 * @param {{
 *  handler?: Promise<typeof import('../handler')> | typeof import('../handler');
 *  isChild?: boolean
 * }} opts
 */
async function reload(conn, restartConnection, opts = {}) {
	if (!opts.handler) opts.handler = importFile(Helper.__filename(path.resolve('./handler.js'))).catch(console.error);
	if (opts.handler instanceof Promise) opts.handler = await opts.handler;
	if (!opts.handler && OldHandler) opts.handler = OldHandler;
	OldHandler = opts.handler;
	var isReloadInit = !!conn.isReloadInit;
	if (restartConnection) {
		try {
			conn.ws.close();
		} catch {}
		// @ts-ignore
		conn.ev.removeAllListeners();
		Object.assign(conn, await start(conn) || {});
	}

	// Assign message like welcome, bye, etc.. to the connection
	Object.assign(conn, getMessageConfig());

	if (!isReloadInit) {
		if (conn.handler) conn.ev.off('messages.upsert', conn.handler);
		if (conn.connectionUpdate) conn.ev.off('connection.update', conn.connectionUpdate);
		if (conn.credsUpdate) conn.ev.off('creds.update', conn.credsUpdate);
		if (conn.participantsUpdate) conn.ev.off('group-participants.update', conn.participantsUpdate);
	}
	if (opts.handler) {
		conn.handler = /** @type {typeof import('../handler')} */ (opts.handler).handler.bind(conn);
		conn.participantsUpdate = /** @type {typeof import('../handler')} */ (opts.handler).participantsUpdate.bind(conn);
	}
	if (!opts.isChild) conn.connectionUpdate = connectionUpdate.bind(conn);
	conn.credsUpdate = authState.saveCreds.bind(conn);

	/** @typedef {Required<EventHandlers>} Event */
	conn.ev.on('messages.upsert', /** @type {Event} */ (conn).handler);
	if (!opts.isChild) conn.ev.on('connection.update', /** @type {Event} */ (conn).connectionUpdate);
	conn.ev.on('creds.update', /** @type {Event} */ (conn).credsUpdate);
	conn.ev.on('group-participants.update', /** @type {Event} */ (conn).participantsUpdate);

	conn.isReloadInit = false;
	return true;
}

/**
 * Handler koneksi — QR, pairing, reconnect, logout.
 * @this {Socket}
 * @param {import('@whiskeysockets/baileys').BaileysEventMap['connection.update']} update
 */
async function connectionUpdate(update) {
	console.log(JSON.stringify(update, null, 2));
	var {
		connection,
		lastDisconnect,
		isNewLogin,
		qr
	} = update;

	// printQRInTerminal sudah dihapus di 6.x — render QR manual di sini
	if (qr && !usePairingCode) {
		console.log('- connection -', 'scan QR ini di WhatsApp (Perangkat Tertaut):');
		qrcode.generate(qr, { small: true });
	}

	if (isNewLogin) this.isInit = true;

	/** @type {number | undefined} */
	var code;
	try {
		code = new Boom(lastDisconnect?.error)?.output?.statusCode;
	} catch {
		// @ts-ignore
		code = lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.output?.payload?.statusCode;
	}

	if (connection === 'close') {
		if (code === DisconnectReason.loggedOut) {
			console.error('- connection -', 'LOGGED OUT — hapus folder sessions lalu login ulang!');
			// Tidak auto-reconnect kalau logged out, percuma
			return;
		}
		// Selain logged out → selalu coba reconnect (termasuk 515 restartRequired,
		// 408 timedOut, 428 connectionClosed, 440 connectionReplaced, 500 badSession)
		console.log('- connection -', `koneksi tertutup (code ${code}), reconnecting...`);
		console.log(await reload(this, true).catch(console.error));
		global.timestamp.connect = new Date;
	} else if (code && code !== DisconnectReason.loggedOut && connection !== 'open') {
		// Kondisi sementara (mis. restartRequired 515 sering datang tanpa 'close')
		if (code === 515) {
			console.log('- connection -', 'restartRequired (515), restarting socket...');
			console.log(await reload(this, true).catch(console.error));
			global.timestamp.connect = new Date;
		}
	}

	if (connection === 'open') console.log('- opened connection -');

	if (db.data == null) loadDatabase();
}

function getMessageConfig() {
	var welcome = 'Hai, @user!\nSelamat datang di grup @subject\n\n@desc';
	var bye = 'Selamat tinggal @user!';
	var spromote = '@user sekarang admin!';
	var sdemote = '@user sekarang bukan admin!';
	var sDesc = 'Deskripsi telah diubah ke \n@desc';
	var sSubject = 'Judul grup telah diubah ke \n@subject';
	var sIcon = 'Icon grup telah diubah!';
	var sRevoke = 'Link group telah diubah ke \n@revoke';

	return {
		welcome,
		bye,
		spromote,
		sdemote,
		sDesc,
		sSubject,
		sIcon,
		sRevoke
	};
}

var conn = start(null, {
	store
}).catch(console.error);

export default {
	start,
	reload,

	conn,
	conns,
	logger,
	connectionOptions,

	authFolder,
	storeFile,
	authState,
	store,

	getMessageConfig
};
