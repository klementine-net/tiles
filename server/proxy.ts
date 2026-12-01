/*
 * Passing the database's requests on. The browser talks to the database (Convex's backend)
 * under this app's own address, so one port is all a host has to open and the app works on an
 * address nobody knew when it was built. The backend itself listens on this machine only.
 *
 * Nothing is read or changed on the way: a request and its answer are piped through, and a
 * WebSocket's opening request is replayed to the backend, after which both sockets are joined
 * and left alone. Who may ask at all is the gate's decision (gate.ts), made before this runs.
 */
import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';

export type Backend = { host: string; port: number };

/** One request to the database and its answer. `target` is the path the backend is asked for. */
export function passOn(
	backend: Backend,
	target: string,
	req: http.IncomingMessage,
	res: http.ServerResponse
): void {
	const upstream = http.request(
		{
			host: backend.host,
			port: backend.port,
			method: req.method,
			path: target,
			headers: req.headers
		},
		(answer) => {
			res.writeHead(answer.statusCode ?? 502, answer.headers);
			answer.pipe(res);
		}
	);
	upstream.on('error', () => {
		if (res.headersSent) return res.destroy();
		res.writeHead(502, { 'content-type': 'application/json' });
		res.end(
			JSON.stringify({ code: 'database_unreachable', detail: 'The database did not answer.' })
		);
	});
	req.on('aborted', () => upstream.destroy());
	req.pipe(upstream);
}

/** A WebSocket to the database: the opening request is replayed, then the two are joined. */
export function passOnUpgrade(
	backend: Backend,
	target: string,
	req: http.IncomingMessage,
	socket: Duplex,
	head: Buffer
): void {
	const upstream = net.connect(backend.port, backend.host, () => {
		const lines = [`${req.method} ${target} HTTP/${req.httpVersion}`];
		for (let i = 0; i < req.rawHeaders.length; i += 2) {
			lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
		}
		upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
		if (head.length) upstream.write(head);
		upstream.pipe(socket);
		socket.pipe(upstream);
	});
	const close = () => {
		upstream.destroy();
		socket.destroy();
	};
	upstream.on('error', close);
	upstream.on('close', close);
	socket.on('error', close);
	socket.on('close', close);
}
