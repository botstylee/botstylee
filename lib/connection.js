// @ts-check
import * as ws from 'ws';
import path from 'path';
import storeSystem from './store.js';
import Helper from './helper.js';
import { HelperConnection } from './simple.js';
import importFile from './import.js';
import db, { loadDatabase } from './database.js';
import single2multi from './single2multi.js';
import P from 'pino';
import pretty from 'pino-pretty';
import inquery from 'inquirer';
import qrcode from 'qrcode-terminal';

// Baileys 7.x (ESM only)
import makeWASocket, {
	DisconnectReason,
	fetchLatestWaWebVersion as versi,
	makeCacheableSignalKeyStore,
	useMultiFileAuthState
} from '@whiskeysockets/baileys';

var stream = pretty({ colorize: true });

var authFolder = storeSystem.fixFileName(`${Helper.opts._[0] || ''}sessions`);
var authFile = `${Helper.opts._[0] || 'session'}.data.json`;

var [isCredsExist, isAuthSingleFileExist, authState] = await Promise.all([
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
	} else if (!isAuthSingleFileExist) {
		console.error('- singleauth -', 'singleauth file not found');
	}
}

var storeFile = `${Helper.opts._[0] || 'data'}.store.json`;
store.readFromFile(storeFile);

// Logger
var logger = P({
	timestamp: () => `,"time":"${new Date().toJSON()}"`,
	level: Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone']
		? 'silent'
		: 'info'
}, stream).child({ class: 'baileys' });

/**
 * @typedef {{
 *  handler?: typeof import('../handler').handler;
 *  participantsUpdate?: typeof import('../handler').participantsUpdate;
 *  groupsUpdate?: typeof import('../handler').groupsUpdate;
 *  onDelete?: typeof import('../handler').deleteUpdate;
 *  connectionUpdate?: typeof connectionUpdate;
 *  credsUpdate?: () => void;
 * }} EventHandlers
 * @typedef {ReturnType<typeof makeWASocket> & EventHandlers & {
 *  isInit?: boolean;
 *  isReloadInit?: boolean;
 *  msgqueque?: import('./queque').default;
 *  logger?: any;
 * }} Socket
 */

var askForNumber = {
	type: 'input',
	name: 'number',
	message: 'Please enter your mobile phone number: ',
	validate: value => {
		let regex = /^[-+\d\s]+$/;
		if (regex.test(value)) return true;
		return 'Please enter a valid phone number...\nexample: +62 811-1111-1111 or 6281111111111';
	}
};

/** @type {Map<string, Socket>} */
var conns = new Map();

/**
 * Konfigurasi dasar socket 7.x (tanpa printQRInTerminal)
 * @param {typeof authState} state
 * @param {boolean} usePairing
 */
function buildConnectionOptions(state, usePairing = false) {
	return {
		// 7.x tidak lagi pakai printQRInTerminal
		auth: {
			creds: state.state.creds,
			keys: makeCacheableSignalKeyStore(state.state.keys, logger)
		},
		logger,
		// pairing mode tidak memakai QR terminal
		// (QR ditangani via event connection.update)
		markOnlineOnConnect: false,
		generateHighQualityLinkPreview: true,
		syncFullHistory: false
	};
}

/**
 * @param {Socket?} oldSocket
 * @param {{
 *  handler?: typeof import('../handler');
 *  isChild?: boolean;
 *  connectionOptions?: Partial<any>;
 *  store: typeof store;
 * }} opts
 */
async function start(oldSocket = null, opts = { store }) {
	var usePairing = !!(Helper.opts['use_number'] || Helper.opts['use_code'] || Helper.opts['use_phone']);
	var connectionOptions = buildConnectionOptions(authState, usePairing);

	/** @type {Socket} */
	var conn = makeWASocket({
		...connectionOptions,
		...opts.connectionOptions,
		getMessage: async () => ({ conversation: '' }),
		browser: ['@botstylee / botstylee', 'safari', '4.0.0'],
		version: (await versi()).version,
		patchMessageBeforeSending: (message) => {
			var requiresPatch = !!(
				message.buttonsMessage ||
				message.templateMessage ||
				message.listMessage
			);
			if (requiresPatch) {
				message = {
					viewOnceMessage: {
						message: {
							messageContextInfo: {
								deviceListMetadataVersion: 2,
								deviceListMetadata: {}
							},
							...message
						}
					}
				};
			}
			return message;
		}
	});

	console.clear();

	// Pairing code (jika pakai --use_number)
	if (usePairing && !conn.authState.creds.registered) {
		var inq = await inquery.prompt(askForNumber);
		var phone = inq.number.replace(/[^0-9]/g, '');
		var code = await conn.requestPairingCode(phone);
		console.log('use this code in your whatsapp: ' + code);
	}

	HelperConnection(conn, { store: opts.store, logger });

	if (oldSocket) {
		conn.isInit = oldSocket.isInit;
		conn.isReloadInit = oldSocket.isReloadInit;
	}
	if (conn.isInit == null) {
		conn.isInit = false;
		conn.isReloadInit = true;
	}

	store.bind(conn.ev, { groupMetadata: conn.groupMetadata });
	await reload(conn, false, opts).then(success => console.log('- bind handler event -', success));

	return conn;
}

var OldHandler = null;

/**
 * @param {Socket} conn
 * @param {boolean} restartConnection
 * @param {{
 *  handler?: Promise<typeof import('../handler')> | typeof import('../handler');
 *  isChild?: boolean;
 * }} opts
 */
async function reload(conn, restartConnection, opts = {}) {
	if (!opts.handler) opts.handler = importFile(Helper.__filename(path.resolve('./handler.js'))).catch(console.error);
	if (opts.handler instanceof Promise) opts.handler = await opts.handler;
	if (!opts.handler && OldHandler) opts.handler = OldHandler;
	OldHandler = opts.handler;

	var isReloadInit = !!conn.isReloadInit;

	if (restartConnection) {
		try { conn.ws.close(); } catch {}
		try { conn.ev.removeAllListeners(); } catch {}
		Object.assign(conn, (await start(conn)) || {});
	}

	// Pesan welcome, bye, dll.
	Object.assign(conn, getMessageConfig());

	if (!isReloadInit) {
		if (conn.handler) conn.ev.off('messages.upsert', conn.handler);
		if (conn.connectionUpdate) conn.ev.off('connection.update', conn.connectionUpdate);
		if (conn.credsUpdate) conn.ev.off('creds.update', conn.credsUpdate);
		if (conn.participantsUpdate) conn.ev.off('group-participants.update', conn.participantsUpdate);
	}

	if (opts.handler) {
		conn.handler = opts.handler.handler.bind(conn);
		conn.participantsUpdate = opts.handler.participantsUpdate.bind(conn);
	}

	if (!opts.isChild) conn.connectionUpdate = connectionUpdate.bind(conn);
	conn.credsUpdate = authState.saveCreds.bind(conn);

	conn.ev.on('messages.upsert', conn.handler);
	if (!opts.isChild) conn.ev.on('connection.update', conn.connectionUpdate);
	conn.ev.on('creds.update', conn.credsUpdate);
	conn.ev.on('group-participants.update', conn.participantsUpdate);

	conn.isReloadInit = false;
	return true;
}

/**
 * @this {Socket}
 * @param {any} update
 */
async function connectionUpdate(update) {
	console.log(JSON.stringify(update, null, 2));

	var { connection, lastDisconnect, isNewLogin, qr } = update;

	// ==== 7.x: render QR di sini (printQRInTerminal dihapus) ====
	if (qr && !this.authState?.creds?.registered) {
		console.log('Scan QR ini di WhatsApp > Linked Devices:');
		qrcode.generate(qr, { small: true });
	}

	if (isNewLogin) this.isInit = true;

	var code = lastDisconnect?.error?.output?.statusCode
		|| lastDisconnect?.error?.output?.payload?.statusCode;

	if (code && code !== DisconnectReason.loggedOut) {
		console.log(await reload(this, true).catch(console.error));
		global.timestamp.connect = new Date();
	}

	if (connection === 'open') console.log('- opened connection -');
	if (connection === 'close') console.log('- connection closed -', code);

	if (db.data == null) loadDatabase();
}

function getMessageConfig() {
	return {
		welcome: 'Hai, @user!\nSelamat datang di grup @subject\n\n@desc',
		bye: 'Selamat tinggal @user!',
		spromote: '@user sekarang admin!',
		sdemote: '@user sekarang bukan admin!',
		sDesc: 'Deskripsi telah diubah ke \n@desc',
		sSubject: 'Judul grup telah diubah ke \n@subject',
		sIcon: 'Icon grup telah diubah!',
		sRevoke: 'Link group telah diubah ke \n@revoke'
	};
}

var conn = start(null, { store }).catch(console.error);

export default {
	start,
	reload,

	conn,
	conns,
	logger,

	authFolder,
	storeFile,
	authState,
	store,

	getMessageConfig
};
