import {
	Client,
	ProtocolError,
	SdkError,
	SdkErrorCode,
	SdkHttpError,
	StreamableHTTPClientTransport,
	UnauthorizedError,
	type FetchLike
} from '@modelcontextprotocol/client';
import { ArtifactError } from '../live/error.ts';

/*
 * A client for an MCP server over Streamable HTTP: what Tiles needs of a database's MCP
 * server, and nothing more. It starts a session (initialize), lists the tools and calls one.
 * The protocol itself (the handshake, the session id, JSON or a stream of events, pages of
 * tools) is the official MCP client library's (`@modelcontextprotocol/client`); this file adds
 * what is Tiles' own: a token as a bearer header, a limit on time and on the length of an
 * answer, no redirect, no request but the ones a query needs, and the codes below. The library
 * runs in the data layer's default runtime and in a node test alike (web APIs only).
 *
 * Every way a server can fail answers with its own code:
 * - `connection_unreachable`: nothing answered in time, or it answered with a server error (5xx);
 * - `connection_token_refused`: it answered 401 or 403;
 * - `connection_not_mcp`: something answered, but not as an MCP server (this includes a server
 *   that names a protocol version the library does not speak, and one with far too many tools);
 * - `query_tool_missing`: the tool that was called is not there;
 * - `query_failed`: the tool ran and said it failed (its words are the detail);
 * - `query_timeout`: the tool did not answer in time;
 * - `query_result_too_large`: its answer is longer than `maxBytes`;
 * - `query_result_unreadable`: its answer does not hold what the tool said it would (the output
 *   schema the tool lists is checked against the data it gives).
 */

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

/** A server may hand its tools out a page at a time; this many pages are more than any has. */
const MAX_TOOL_PAGES = 10;

const fail = (code: ConstructorParameters<typeof ArtifactError>[0], detail: string): never => {
	throw new ArtifactError(code, detail);
};

/** Text a server wrote, cut to a length a card or an agent can show. */
export const cut = (text: string, max = 500) =>
	text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** What ends an answer that grows past the limit. */
class TooLong extends Error {}

/**
 * The same response, but its body ends with an error once it is longer than `max` bytes. The
 * body is read by hand, one chunk at a time, and not piped through a transform: a reader that
 * gives up early (the library does, for an answer it has no use for) would leave a pipe to fail
 * later, in the data layer's runtime, as an error nobody catches.
 */
function capped(res: Response, max: number): Response {
	if (!res.body) return res;
	const reader = res.body.getReader();
	let seen = 0;
	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			try {
				const chunk = await reader.read();
				if (chunk.done) {
					controller.close();
					return;
				}
				seen += chunk.value.byteLength;
				if (seen > max) {
					controller.error(new TooLong());
					await reader.cancel().catch(() => undefined);
				} else {
					controller.enqueue(chunk.value);
				}
			} catch (e) {
				// The reader gave up while this was waiting (or the answer broke off): nothing to tell.
				controller.error(e);
			}
		},
		cancel: (reason) => reader.cancel(reason)
	});
	return new Response(body, {
		status: res.status,
		statusText: res.statusText,
		headers: res.headers
	});
}

/** A session with one server: open it, then list its tools or call one. */
export class McpSession {
	#o: Required<Omit<McpOptions, 'token'>> & { token?: string };
	#client = new Client({ name: 'tiles', version: '0.0.1' }, { listMaxPages: MAX_TOOL_PAGES });
	#transport: StreamableHTTPClientTransport;
	/** Every request that has not answered yet, with what ends it. */
	#inFlight = new Map<Promise<void>, () => void>();
	/** Set when a request of this session was given up for being slow. */
	#slow = false;

	constructor(o: McpOptions) {
		this.#o = {
			timeoutMs: 20_000,
			maxBytes: 2_000_000,
			fetch: globalThis.fetch.bind(globalThis),
			...o
		};
		this.#transport = new StreamableHTTPClientTransport(new URL(this.#o.url), {
			// A redirect is an answer from somewhere else, with the token in the request: never followed.
			requestInit: {
				headers: this.#o.token ? { authorization: `Bearer ${this.#o.token}` } : {},
				redirect: 'error'
			},
			fetch: this.#fetch
		});
	}

	/** Starts the session: the server says who it is and which version it speaks. */
	async open(): Promise<void> {
		await this.#run('connect', () =>
			this.#client.connect(this.#transport, { timeout: this.#o.timeoutMs })
		);
	}

	/** Every tool the server has. */
	async tools(): Promise<McpTool[]> {
		const list = await this.#run('connect', () =>
			this.#client.listTools(undefined, { timeout: this.#o.timeoutMs })
		);
		return list.tools as McpTool[];
	}

	/** Calls a tool and answers what it gave; a tool that says it failed is `query_failed`. */
	async call(name: string, args: Record<string, unknown>): Promise<McpAnswer> {
		const result = (await this.#run('call', () =>
			this.#client.callTool({ name, arguments: args }, { timeout: this.#o.timeoutMs })
		)) as McpAnswer;
		if (result.isError === true) {
			fail('query_failed', textOf(result) || 'The tool said it failed, without saying why.');
		}
		return result;
	}

	/**
	 * Ends the session on the server, if it keeps one, and every request still open: the run is
	 * over when this returns, with nothing left asking. Nothing fails here, and it never takes
	 * longer than one request may.
	 */
	async close(): Promise<void> {
		const timer = setTimeout(() => this.#endRequests(), this.#o.timeoutMs);
		try {
			await this.#transport.terminateSession();
		} catch {
			// A session the server could not end runs out on its own.
		}
		await this.#client.close().catch(() => undefined);
		// A library that gives up on a call tells the server so, without waiting for its answer:
		// that request, and a call nobody reads any more, are ended and waited for here.
		this.#endRequests();
		await Promise.allSettled([...this.#inFlight.keys()]);
		clearTimeout(timer);
	}

	#endRequests() {
		for (const end of this.#inFlight.values()) end();
	}

	/**
	 * The fetch the library sends its requests through: the one handed in, with its time and its
	 * answers' length limited and every request counted until it is answered. It makes no request
	 * for the stream of server-sent messages the library would otherwise open beside the session:
	 * a query needs none, and a server answers 405 to it as a server that has none.
	 */
	#fetch: FetchLike = (input, init) => {
		if (init?.method === 'GET') return Promise.resolve(new Response(null, { status: 405 }));
		const own = new AbortController();
		let answered = false;
		// Only a request still waiting for its answer is ever ended: the data layer's runtime fails
		// the whole run when it is asked to end one whose answer has come (it closes a body that
		// is closed already). An answer's body is ended by whoever reads it, through its cancel.
		const end = (reason?: unknown) => {
			if (!answered) own.abort(reason);
		};
		const theirs = init?.signal;
		if (theirs?.aborted) end(theirs.reason);
		else theirs?.addEventListener('abort', () => end(theirs.reason), { once: true });
		// The wait for an answer to begin is limited here; how long the answer itself takes is the
		// library's request time.
		const timer = setTimeout(() => {
			this.#slow = true;
			end();
		}, this.#o.timeoutMs);
		const request = this.#o
			.fetch(input, { ...init, signal: own.signal })
			.then((res) => capped(res, this.#o.maxBytes));
		const settle = () => {
			answered = true;
			clearTimeout(timer);
		};
		const settled = request.then(settle, settle);
		this.#inFlight.set(settled, end);
		void settled.then(() => this.#inFlight.delete(settled));
		return request;
	};

	/** Every way the library can fail, as Tiles' own codes. */
	async #run<T>(phase: Phase, work: () => Promise<T>): Promise<T> {
		try {
			return await work();
		} catch (e) {
			if (e instanceof ArtifactError) throw e;
			const cause = (e as { cause?: unknown } | null)?.cause;
			if (e instanceof TooLong || cause instanceof TooLong) {
				if (phase === 'call') {
					fail(
						'query_result_too_large',
						`The answer is longer than ${this.#o.maxBytes} bytes. Add a LIMIT, or sum it up in the query.`
					);
				}
				fail('connection_not_mcp', 'The server’s answer is far longer than an MCP answer.');
			}
			if (e instanceof SdkHttpError) this.#status(e.status);
			if (e instanceof UnauthorizedError) this.#status(401);
			if (this.#slow || (e instanceof SdkError && e.code === SdkErrorCode.RequestTimeout)) {
				this.#late(phase);
			}
			if (e instanceof SdkError && e.code === SdkErrorCode.ListPaginationExceeded) {
				fail('connection_not_mcp', 'The server lists far more tools than an MCP server has.');
			}
			if (e instanceof ProtocolError) {
				const words = cut(e.message);
				if (phase === 'call') {
					// A tool whose answer does not hold what its own output schema says: the library
					// refuses it, and the answer is no use as given.
					if (/output schema/i.test(words)) {
						fail(
							'query_result_unreadable',
							`The answer does not match the tool’s own description of it: ${words}`
						);
					}
					// -32602 is what a server answers for a tool it does not have (and for wrong arguments).
					if (
						e.code === -32602 &&
						/tool/i.test(words) &&
						/unknown|not found|no such/i.test(words)
					) {
						fail('query_tool_missing', `The server has no such tool: ${words}`);
					}
					fail('query_failed', words);
				}
				fail('connection_not_mcp', `The server refused the request: ${words}`);
			}
			// A request that never reached anything (refused, no route, a redirect that was not followed).
			if (e instanceof TypeError)
				fail('connection_unreachable', 'Nothing answered at this address.');
			// Whatever else the library says (not JSON, a version it does not speak, …): not MCP.
			return fail(
				'connection_not_mcp',
				`The address did not answer as an MCP server: ${cut(String((e as Error | null)?.message ?? e))}`
			);
		}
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
}

/** The words of an answer's text content, joined. */
export function textOf(answer: McpAnswer): string {
	return (answer.content ?? [])
		.filter((part) => part?.type === 'text' && typeof part.text === 'string')
		.map((part) => part.text as string)
		.join('\n')
		.trim();
}
