/*
 * The one port. Every request and every WebSocket first meets the gate (gate.ts); what passes
 * goes to the database when its path says so (proxy.ts) and to the app otherwise (SvelteKit's
 * Node build, build/handler.js).
 */
import http from 'node:http';
import { join } from 'node:path';
import type { Duplex } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { check, databaseTarget, pathOf, SIGN_IN_PATH, type Ask, type Mode } from './gate.ts';
import { passOn, passOnUpgrade, type Backend } from './proxy.ts';

export type ServeOptions = {
	host: string;
	port: number;
	/** The app's folder, with build/ in it. */
	root: string;
	backend: Backend;
	mode: Mode;
	/** Requests the server answers itself before the app sees them (the sign-in form's target). */
	own?: (req: http.IncomingMessage, res: http.ServerResponse, path: string) => boolean;
};

type Handler = (req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void;

const first = (value: string | string[] | undefined) =>
	(Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim() || undefined;

/**
 * Where the request says it was sent, for the app to know its own address. On this machine
 * that is plain http and the Host header. Behind a host's proxy (password mode) the proxy's
 * word is taken: it ends TLS and names the public host. `ORIGIN` in the environment wins over
 * both (SvelteKit's Node adapter reads it).
 */
function forwarded(req: http.IncomingMessage, mode: Mode): { proto: string; host: string } {
	const host = first(req.headers.host) ?? '';
	if (mode.kind === 'local') return { proto: 'http', host };
	const proto = first(req.headers['x-forwarded-proto']);
	return {
		proto: proto === 'https' || proto === 'http' ? proto : 'http',
		host: first(req.headers['x-forwarded-host']) ?? host
	};
}

function ask(req: http.IncomingMessage, mode: Mode, upgrade: boolean): Ask {
	return {
		method: req.method ?? 'GET',
		url: req.url ?? '',
		// On this machine only the real Host counts: the check is that it names this machine.
		host: mode.kind === 'local' ? first(req.headers.host) : forwarded(req, mode).host,
		origin: first(req.headers.origin),
		cookie: first(req.headers.cookie),
		upgrade
	};
}

/** Starts listening. The app's build has to exist (`pnpm build`). */
export async function serve(options: ServeOptions): Promise<http.Server> {
	const { mode, backend } = options;
	// SvelteKit's Node adapter reads these once, when its handler is loaded. A body may be as
	// large as an agent's biggest write; where the request was sent comes from two headers this
	// server sets itself on every request (below), never from the client.
	process.env.BODY_SIZE_LIMIT ??= '16M';
	process.env.PROTOCOL_HEADER = 'x-forwarded-proto';
	process.env.HOST_HEADER = 'x-forwarded-host';
	delete process.env.PORT_HEADER;
	const built = pathToFileURL(join(options.root, 'build', 'handler.js')).href;
	const { handler } = (await import(built)) as { handler: Handler };

	const server = http.createServer((req, res) => {
		const refusal = check(ask(req, mode, false), mode);
		if (refusal) {
			if (refusal.signIn) {
				const to = pathOf(req.url ?? '');
				const back = to && to.path !== '/' ? `?to=${encodeURIComponent(to.path + to.search)}` : '';
				res.writeHead(303, { location: `${SIGN_IN_PATH}${back}`, 'cache-control': 'no-store' });
				return res.end();
			}
			res.writeHead(refusal.status, {
				'content-type': 'application/json',
				'cache-control': 'no-store'
			});
			return res.end(JSON.stringify({ code: refusal.code, detail: refusal.detail }));
		}

		const database = databaseTarget(req.url ?? '');
		if (database !== null) return passOn(backend, database, req, res);

		const path = pathOf(req.url ?? '')?.path ?? '/';
		if (options.own?.(req, res, path)) return;

		const from = forwarded(req, mode);
		req.headers['x-forwarded-proto'] = from.proto;
		req.headers['x-forwarded-host'] = from.host;
		handler(req, res, () => {
			res.writeHead(404, { 'content-type': 'application/json' });
			res.end(JSON.stringify({ code: 'not_found', detail: 'There is nothing at this address.' }));
		});
	});

	// The app has no sockets of its own: an upgrade is the database's or nobody's.
	server.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
		const database = databaseTarget(req.url ?? '');
		const refusal = check(ask(req, mode, true), mode);
		if (refusal || database === null) {
			const status = refusal ? `${refusal.status} ${refusal.code}` : '404 not_found';
			socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
			return;
		}
		passOnUpgrade(backend, database, req, socket, head);
	});

	await new Promise<void>((resolve, reject) => {
		server.once('error', reject);
		server.listen(options.port, options.host, () => {
			server.off('error', reject);
			resolve();
		});
	});
	return server;
}
