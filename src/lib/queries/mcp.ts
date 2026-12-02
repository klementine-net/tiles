import { ArtifactError } from '../live/error.ts';

/*
 * A small client for an MCP server over Streamable HTTP: what Tiles needs of a database's MCP
 * server, and nothing more. It starts a session (initialize), lists the tools and calls one.
 * Web APIs only (fetch, streams, AbortController), so the data layer's actions and a node test
 * run the same code. A server may answer as JSON or as a stream of events; a session id it
 * hands out is sent back on every later request.
 *
 * Every way a server can fail answers with its own code:
 * - `connection_unreachable`: nothing answered in time, or it answered with a server error (5xx);
 * - `connection_token_refused`: it answered 401 or 403;
 * - `connection_not_mcp`: something answered, but not as an MCP server;
 * - `query_tool_missing`: the tool that was called is not there;
 * - `query_failed`: the tool ran and said it failed (its words are the detail);
 * - `query_timeout`: the tool did not answer in time;
 * - `query_result_too_large`: its answer is longer than `maxBytes`.
 */

/** The protocol version Tiles speaks; the server may answer with its own. */
export const MCP_PROTOCOL = '2025-06-18';

/** One tool as a server lists it. */
export type McpTool = {
	name: string;
	description?: string;
	inputSchema?: {
		properties?: Record<string, { type?: unknown; description?: unknown }>;
		required?: unknown;
	};
	annotations?: { readOnlyHint?: unknown };
};

/** What a tool answered: its content, and what it gave as data (`structuredContent`). */
export type McpAnswer = {
	content?: { type?: unknown; text?: unknown }[];
	structuredContent?: unknown;
	isError?: unknown;
};

export type McpOptions = {
	/** The server's address, as the person gave it. */
	url: string;
	/** Sent as `Authorization: Bearer <token>`; left out when there is none. */
	token?: string;
	/** How long one request may take before it is given up. */
	timeoutMs?: number;
	/** How long an answer may be, in bytes, before it is refused. */
	maxBytes?: number;
	/** The fetch to use (a test hands in its own). */
	fetch?: typeof fetch;
};

/** Starting the session and listing tools (`connect`), or running the query (`call`). */
type Phase = 'connect' | 'call';

const fail = (code: ConstructorParameters<typeof ArtifactError>[0], detail: string): never => {
	throw new ArtifactError(code, detail);
};

/** A session with one server: open it, then list its tools or call one. */
export class McpSession {
	#o: Required<Omit<McpOptions, 'token'>> & { token?: string };
	#session: string | undefined;
	#version = MCP_PROTOCOL;
	#id = 0;

	constructor(o: McpOptions) {
		this.#o = {
			timeoutMs: 20_000,
			maxBytes: 2_000_000,
			fetch: globalThis.fetch.bind(globalThis),
			...o
		};
	}

	/** Starts the session: the server says who it is and which version it speaks. */
	async open(): Promise<void> {
		const result = (await this.#request(
			'initialize',
			{
				protocolVersion: MCP_PROTOCOL,
				capabilities: {},
				clientInfo: { name: 'tiles', version: '0.0.1' }
			},
			'connect'
		)) as { protocolVersion?: unknown } | null;
		if (typeof result !== 'object' || result === null) {
			fail('connection_not_mcp', 'The server answered `initialize` without a result.');
		}
		if (typeof result!.protocolVersion === 'string') this.#version = result!.protocolVersion;
		await this.#notify('notifications/initialized');
	}

	/** Every tool the server has (it may hand them out a page at a time). */
	async tools(): Promise<McpTool[]> {
		const tools: McpTool[] = [];
		let cursor: string | undefined;
		for (let page = 0; page < 10; page++) {
			const result = (await this.#request('tools/list', cursor ? { cursor } : {}, 'connect')) as {
				tools?: unknown;
				nextCursor?: unknown;
			} | null;
			if (!result || !Array.isArray(result.tools)) {
				fail('connection_not_mcp', 'The server’s list of tools is not a list.');
			}
			for (const tool of result!.tools as unknown[]) {
				const t = tool as McpTool | null;
				if (t && typeof t.name === 'string') tools.push(t);
			}
			if (typeof result!.nextCursor !== 'string' || !result!.nextCursor) break;
			cursor = result!.nextCursor;
		}
		return tools;
	}

	/** Calls a tool and answers what it gave; a tool that says it failed is `query_failed`. */
	async call(name: string, args: Record<string, unknown>): Promise<McpAnswer> {
		const result = (await this.#request(
			'tools/call',
			{ name, arguments: args },
			'call'
		)) as McpAnswer | null;
		if (typeof result !== 'object' || result === null) {
			fail('connection_not_mcp', 'The server answered the call without a result.');
		}
		if (result!.isError === true) {
			fail('query_failed', textOf(result!) || 'The tool said it failed, without saying why.');
		}
		return result!;
	}

	/** Ends the session on the server, if it keeps one. Nothing fails here. */
	async close(): Promise<void> {
		if (!this.#session) return;
		try {
			const { res, done } = await this.#fetch('DELETE', undefined, 'connect');
			await res.body?.cancel().catch(() => undefined);
			done();
		} catch {
			// A session the server could not end runs out on its own.
		}
	}

	async #notify(method: string) {
		const { res, done } = await this.#fetch('POST', { jsonrpc: '2.0', method }, 'connect');
		await res.body?.cancel().catch(() => undefined);
		done();
		if (res.status >= 400) this.#status(res.status);
	}

	async #request(method: string, params: unknown, phase: Phase): Promise<unknown> {
		const id = ++this.#id;
		const { res, done } = await this.#fetch('POST', { jsonrpc: '2.0', id, method, params }, phase);
		let message: unknown;
		try {
			const session = res.headers.get('mcp-session-id');
			if (session) this.#session = session;
			if (res.status >= 400) {
				await res.body?.cancel().catch(() => undefined);
				this.#status(res.status);
			}
			const type = res.headers.get('content-type') ?? '';
			message = type.includes('text/event-stream')
				? await this.#fromEvents(res, id, phase)
				: await this.#fromJson(res, phase);
		} finally {
			done();
		}
		const reply = message as { id?: unknown; result?: unknown; error?: unknown } | null;
		if (typeof reply !== 'object' || reply === null || reply.id !== id) {
			fail('connection_not_mcp', `The server did not answer \`${method}\` as MCP does.`);
		}
		if (reply!.error !== undefined) {
			const error = reply!.error as { code?: unknown; message?: unknown } | null;
			const words = typeof error?.message === 'string' ? error.message : 'no reason given';
			if (method === 'tools/call') {
				// -32602 is what a server answers for a tool it does not have (and for wrong arguments).
				if (
					error?.code === -32602 &&
					/tool/i.test(words) &&
					/unknown|not found|no such/i.test(words)
				) {
					fail('query_tool_missing', `The server has no such tool: ${cut(words)}`);
				}
				fail('query_failed', cut(words));
			}
			fail('connection_not_mcp', `The server refused \`${method}\`: ${cut(words)}`);
		}
		return reply!.result;
	}

	#status(status: number): never {
		if (status === 401 || status === 403) {
			fail('connection_token_refused', `The server refused the token (HTTP ${status}).`);
		}
		if (status >= 500) fail('connection_unreachable', `The server failed (HTTP ${status}).`);
		return fail('connection_not_mcp', `The address answered HTTP ${status}, not as an MCP server.`);
	}

	#late(phase: Phase): never {
		const seconds = this.#o.timeoutMs / 1000;
		if (phase === 'call') fail('query_timeout', `The query did not answer within ${seconds} s.`);
		return fail('connection_unreachable', `The server did not answer within ${seconds} s.`);
	}

	/**
	 * One request. Its time runs until `done` is called, so reading the answer counts too: a
	 * server that sends its head and then nothing is given up as one that sends nothing.
	 */
	async #fetch(method: 'POST' | 'DELETE', body: unknown, phase: Phase) {
		const headers: Record<string, string> = {
			accept: 'application/json, text/event-stream',
			'mcp-protocol-version': this.#version
		};
		if (body !== undefined) headers['content-type'] = 'application/json';
		if (this.#o.token) headers.authorization = `Bearer ${this.#o.token}`;
		if (this.#session) headers['mcp-session-id'] = this.#session;
		const abort = new AbortController();
		const timer = setTimeout(() => abort.abort(), this.#o.timeoutMs);
		const done = () => clearTimeout(timer);
		this.#abort = abort;
		try {
			const res = await this.#o.fetch(this.#o.url, {
				method,
				headers,
				body: body === undefined ? undefined : JSON.stringify(body),
				signal: abort.signal,
				redirect: 'error'
			});
			return { res, done };
		} catch {
			done();
			if (abort.signal.aborted) this.#late(phase);
			return fail('connection_unreachable', 'Nothing answered at this address.');
		}
	}

	#abort: AbortController | undefined;

	/** Reads the answer's bytes as they come, up to `maxBytes`; `each` may stop early (true). */
	async #read(res: Response, phase: Phase, each?: (text: string) => boolean) {
		const reader = res.body?.getReader();
		if (!reader) return '';
		let text = '';
		let bytes = 0;
		const decoder = new TextDecoder();
		for (;;) {
			let chunk: ReadableStreamReadResult<Uint8Array>;
			try {
				chunk = await reader.read();
			} catch {
				if (this.#abort?.signal.aborted) this.#late(phase);
				return fail('connection_unreachable', 'The answer broke off.');
			}
			if (chunk.done) break;
			bytes += chunk.value.byteLength;
			if (bytes > this.#o.maxBytes) {
				await reader.cancel().catch(() => undefined);
				if (phase === 'call') {
					fail(
						'query_result_too_large',
						`The answer is longer than ${this.#o.maxBytes} bytes. Add a LIMIT, or sum it up in the query.`
					);
				}
				fail('connection_not_mcp', 'The server’s answer is far longer than an MCP answer.');
			}
			text += decoder.decode(chunk.value, { stream: true });
			if (each?.(text)) {
				await reader.cancel().catch(() => undefined);
				return text;
			}
		}
		return text + decoder.decode();
	}

	async #fromJson(res: Response, phase: Phase): Promise<unknown> {
		const text = await this.#read(res, phase);
		try {
			return JSON.parse(text);
		} catch {
			return fail('connection_not_mcp', 'The address answered, but not with JSON.');
		}
	}

	/** A stream of events: the one that answers request `id` (others are the server's own notes). */
	async #fromEvents(res: Response, id: number, phase: Phase): Promise<unknown> {
		let found: unknown;
		const scan = (text: string) => {
			for (const event of text.split(/\r?\n\r?\n/).slice(0, -1)) {
				const data = event
					.split(/\r?\n/)
					.filter((line) => line.startsWith('data:'))
					.map((line) => line.slice(5).replace(/^ /, ''))
					.join('\n');
				if (!data) continue;
				try {
					const message = JSON.parse(data) as { id?: unknown };
					if (message?.id === id) {
						found = message;
						return true;
					}
				} catch {
					// Not a message of the protocol: left aside.
				}
			}
			return false;
		};
		const text = await this.#read(res, phase, scan);
		if (found === undefined) scan(`${text}\n\n`);
		if (found === undefined) fail('connection_not_mcp', 'The stream of events held no answer.');
		return found;
	}
}

/** The words of an answer's text content, joined. */
export function textOf(answer: McpAnswer): string {
	return (answer.content ?? [])
		.filter((part) => part?.type === 'text' && typeof part.text === 'string')
		.map((part) => part.text as string)
		.join('\n')
		.trim();
}

/** Text a server wrote, cut to a length a card or an agent can show. */
export const cut = (text: string, max = 500) =>
	text.length > max ? `${text.slice(0, max - 1)}…` : text;
