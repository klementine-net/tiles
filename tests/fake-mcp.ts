import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/*
 * A made-up database MCP server for the tests (node tests and the browser test): Streamable
 * HTTP on this machine, with a small table to answer from, and every way a real one can go
 * wrong on demand. It is not a database: it answers SQL it recognises from `answer`, and
 * whatever the test sets.
 */

export type FakeTool = {
	name: string;
	description?: string;
	inputSchema: {
		type: 'object';
		properties: Record<string, { type: string }>;
		required?: string[];
	};
	annotations?: { readOnlyHint?: boolean };
	/** What the tool says its answer's data (`structuredContent`) looks like. */
	outputSchema?: {
		type: 'object';
		properties: Record<string, { type: string }>;
		required?: string[];
	};
};

export type FakeAnswer =
	| { content: { type: 'text'; text: string }[]; structuredContent?: unknown; isError?: boolean }
	/** A JSON-RPC error instead of a result. */
	| { rpcError: { code: number; message: string } };

export type FakeOptions = {
	/** The token it takes as `Authorization: Bearer …`; anything else is answered 401. */
	token: string | undefined;
	/** Hands out a session id on `initialize` and answers 400 to a request without it. */
	session: boolean;
	/** Answers as a stream of events (text/event-stream) instead of JSON. */
	stream: boolean;
	tools: FakeTool[];
	/** What a call of a tool answers. */
	answer: (tool: string, args: Record<string, unknown>) => FakeAnswer;
	/** Every request is answered with this HTTP status and a page of HTML. */
	status: number | undefined;
	/** A call waits this long before it answers. */
	delayMs: number;
	/** A call answers with this many bytes of rows. */
	bytes: number | undefined;
};

export const TRAFFIC = [
	{ month: '2026-01', visits: 1200, signups: '80' },
	{ month: '2026-02', visits: 1500, signups: '96' },
	{ month: '2026-03', visits: 1750, signups: '121' }
];

export const QUERY_TOOL: FakeTool = {
	name: 'query',
	description: 'Run a read-only SQL query.',
	inputSchema: { type: 'object', properties: { sql: { type: 'string' } }, required: ['sql'] },
	annotations: { readOnlyHint: true }
};

const json = (text: string) => ({ content: [{ type: 'text' as const, text }] });

/** The table it knows: `traffic`, read whole or summed up. */
export function defaultAnswer(_tool: string, args: Record<string, unknown>): FakeAnswer {
	const sql = String(args.sql ?? args.query ?? '').toLowerCase();
	if (/from\s+nowhere/.test(sql)) {
		return { ...json('ERROR: relation "nowhere" does not exist'), isError: true };
	}
	if (/sum\(/.test(sql)) return json(JSON.stringify([{ total: '4450' }]));
	if (/from\s+traffic/.test(sql)) return json(JSON.stringify(TRAFFIC, null, 2));
	return json(JSON.stringify([]));
}

export const defaults = (): FakeOptions => ({
	token: 'secret-token',
	session: true,
	stream: false,
	tools: [QUERY_TOOL],
	answer: defaultAnswer,
	status: undefined,
	delayMs: 0,
	bytes: undefined
});

export type FakeMcp = {
	url: string;
	/** Changes how it answers from now on. */
	set: (o: Partial<FakeOptions>) => void;
	/** Back to the defaults. */
	reset: () => void;
	/** The SQL each call carried, in order. */
	calls: string[];
	/** The headers of every request, in order. */
	headers: Record<string, string | string[] | undefined>[];
	/** The method (GET, POST, DELETE) of every request, in order. */
	methods: string[];
	close: () => Promise<void>;
};

async function bodyOf(req: IncomingMessage): Promise<string> {
	let text = '';
	for await (const chunk of req) text += chunk;
	return text;
}

/** Starts it on a free port of this machine; `path` is where it answers (/mcp). */
export async function startFakeMcp(path = '/mcp'): Promise<FakeMcp> {
	let o = defaults();
	let sessions = 0;
	const live = new Set<string>();
	const calls: string[] = [];
	const headers: Record<string, string | string[] | undefined>[] = [];
	const methods: string[] = [];

	const reply = (
		res: ServerResponse,
		id: unknown,
		message: object,
		extra: Record<string, string> = {}
	) => {
		const body = JSON.stringify({ jsonrpc: '2.0', id, ...message });
		if (o.stream) {
			res.writeHead(200, { 'content-type': 'text/event-stream', ...extra });
			// A note of the server's own first, then the answer, as a real server may send.
			res.write(
				`event: message\ndata: {"jsonrpc":"2.0","method":"notifications/message","params":{"level":"info","data":"working"}}\n\n`
			);
			res.end(`event: message\ndata: ${body}\n\n`);
		} else {
			res.writeHead(200, { 'content-type': 'application/json', ...extra });
			res.end(body);
		}
	};

	const server = createServer(async (req, res) => {
		headers.push({ ...req.headers });
		methods.push(req.method ?? '');
		if (o.status !== undefined) {
			res.writeHead(o.status, { 'content-type': 'text/html' });
			res.end('<html><body>Not here</body></html>');
			return;
		}
		if (new URL(req.url ?? '/', 'http://x').pathname !== path) {
			res.writeHead(404, { 'content-type': 'text/html' });
			res.end('<html><body>Not found</body></html>');
			return;
		}
		if (o.token !== undefined && req.headers.authorization !== `Bearer ${o.token}`) {
			res.writeHead(401, { 'content-type': 'application/json' });
			res.end('{"error":"invalid_token"}');
			return;
		}
		if (req.method === 'DELETE') {
			live.delete(String(req.headers['mcp-session-id']));
			res.writeHead(204).end();
			return;
		}
		if (req.method !== 'POST') {
			res.writeHead(405).end();
			return;
		}
		const message = JSON.parse(await bodyOf(req)) as {
			id?: unknown;
			method: string;
			params?: { name?: string; arguments?: Record<string, unknown> };
		};
		if (message.method !== 'initialize' && o.session) {
			const id = req.headers['mcp-session-id'];
			if (typeof id !== 'string' || !live.has(id)) {
				res.writeHead(400, { 'content-type': 'application/json' });
				res.end('{"error":"no session"}');
				return;
			}
		}
		if (message.id === undefined) {
			res.writeHead(202).end();
			return;
		}
		if (message.method === 'initialize') {
			const extra: Record<string, string> = {};
			if (o.session) {
				const id = `session-${++sessions}`;
				live.add(id);
				extra['mcp-session-id'] = id;
			}
			reply(
				res,
				message.id,
				{
					result: {
						protocolVersion: '2025-06-18',
						capabilities: { tools: {} },
						serverInfo: { name: 'fake-db', version: '1.0.0' }
					}
				},
				extra
			);
			return;
		}
		if (message.method === 'tools/list') {
			reply(res, message.id, { result: { tools: o.tools } });
			return;
		}
		if (message.method === 'tools/call') {
			const name = message.params?.name ?? '';
			const args = message.params?.arguments ?? {};
			calls.push(String(args.sql ?? args.query ?? ''));
			if (o.delayMs > 0) await new Promise((done) => setTimeout(done, o.delayMs));
			if (res.destroyed) return;
			if (o.bytes !== undefined) {
				const row = JSON.stringify({ n: 1, text: 'x'.repeat(200) });
				const rows = Array.from({ length: Math.ceil(o.bytes / row.length) }, () => row);
				reply(res, message.id, { result: json(`[${rows.join(',')}]`) });
				return;
			}
			if (!o.tools.some((tool) => tool.name === name)) {
				reply(res, message.id, { error: { code: -32602, message: `Unknown tool: ${name}` } });
				return;
			}
			const answer = o.answer(name, args);
			if ('rpcError' in answer) reply(res, message.id, { error: answer.rpcError });
			else reply(res, message.id, { result: answer });
			return;
		}
		reply(res, message.id, { error: { code: -32601, message: 'Method not found' } });
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const { port } = server.address() as AddressInfo;
	return {
		url: `http://127.0.0.1:${port}${path}`,
		set: (patch) => (o = { ...o, ...patch }),
		reset: () => (o = defaults()),
		calls,
		headers,
		methods,
		close: () =>
			new Promise<void>((done) => {
				server.closeAllConnections();
				server.close(() => done());
			})
	};
}
