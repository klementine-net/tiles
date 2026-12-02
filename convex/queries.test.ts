/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

/*
 * Connections and the queries dashboard cards run through them, on the data layer: who may add
 * and remove a connection, that its token never comes back out, and a card's runs from asking
 * to the answer, with every refusal kept for the card it is about. The database MCP server is
 * a made-up one behind `fetch` (the node tests run the client against a real HTTP server).
 */

const modules = import.meta.glob(['./**/*.ts', './**/*.js', '!./**/*.test.ts', '!./**/*.d.ts']);

async function code(call: Promise<unknown>): Promise<string> {
	try {
		await call;
		return 'ok';
	} catch (e) {
		if (e instanceof ConvexError) return (e.data as { code: string }).code;
		throw e;
	}
}

const DB_TOKEN = 'db-secret-token-1234567890';
const AGENT_A = 'a'.repeat(40);
const URL_A = 'https://db.example.com/mcp';

type Server = {
	token: string;
	/** What a call answers: rows, or the database's refusal. */
	answer: (sql: string) => { rows: object[] } | { error: string };
	status?: number;
	calls: string[];
};

/** A database MCP server as `fetch` sees it: JSON-RPC in, JSON out. */
function serve(server: Server) {
	return async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
		const headers = new Headers(init?.headers);
		if (server.status) return new Response('<html></html>', { status: server.status });
		if (headers.get('authorization') !== `Bearer ${server.token}`) {
			return new Response('{}', { status: 401 });
		}
		if (init?.method === 'DELETE') return new Response(null, { status: 204 });
		const message = JSON.parse(String(init?.body)) as {
			id?: number;
			method: string;
			params?: { name?: string; arguments?: { sql?: string } };
		};
		if (message.id === undefined) return new Response(null, { status: 202 });
		const reply = (result: unknown) =>
			new Response(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }), {
				headers: { 'content-type': 'application/json' }
			});
		if (message.method === 'initialize') {
			return reply({
				protocolVersion: '2025-06-18',
				capabilities: { tools: {} },
				serverInfo: { name: 'db', version: '1.0.0' }
			});
		}
		if (message.method === 'tools/list') {
			return reply({
				tools: [
					{
						name: 'query',
						inputSchema: {
							type: 'object',
							properties: { sql: { type: 'string' } },
							required: ['sql']
						}
					}
				]
			});
		}
		const sql = message.params?.arguments?.sql ?? '';
		server.calls.push(sql);
		const found = server.answer(sql);
		return 'error' in found
			? reply({ content: [{ type: 'text', text: found.error }], isError: true })
			: reply({ content: [{ type: 'text', text: JSON.stringify(found.rows) }] });
	};
}

/** Two people in two workspaces, Alice's agent, and the database server every fetch reaches. */
async function world() {
	const server: Server = {
		token: DB_TOKEN,
		answer: () => ({
			rows: [
				{ month: 'Jan', visits: 1200 },
				{ month: 'Feb', visits: 1500 }
			]
		}),
		calls: []
	};
	vi.stubGlobal('fetch', vi.fn(serve(server)));
	const t = convexTest(schema, modules);
	const alice = t.withIdentity({ tokenIdentifier: 'test|alice', name: 'Alice' });
	const bob = t.withIdentity({ tokenIdentifier: 'test|bob', name: 'Bob' });
	const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
	const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
	await alice.mutation(api.tokens.create, { workspaceId: a, name: 'Agent A', token: AGENT_A });
	const settle = () => t.finishAllScheduledFunctions(vi.runAllTimers);
	return { t, alice, bob, a, b, server, settle };
}

const card = (id: string, data: object, kind = 'table') => ({
	id,
	json: JSON.stringify({ id, type: 'card', order: 'a0', kind, title: 'Visits', width: 3, data })
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('connections', () => {
	test('one is kept only once its server is reached and has a tool that runs SQL', async () => {
		const { alice, a, server } = await world();
		const add = (o: Partial<{ name: string; url: string; token: string }> = {}) =>
			alice.action(api.connections.add, {
				workspaceId: a,
				name: 'Sales',
				url: URL_A,
				token: DB_TOKEN,
				...o
			});
		expect(await code(add({ name: ' ' }))).toBe('name_invalid');
		expect(await code(add({ url: 'http://db.example.com/mcp' }))).toBe('connection_url_invalid');
		expect(await code(add({ token: 'wrong' }))).toBe('connection_token_refused');
		server.status = 404;
		expect(await code(add())).toBe('connection_not_mcp');
		server.status = undefined;
		expect(await code(add())).toBe('ok');
		const [connection] = await alice.query(api.connections.list, { workspaceId: a });
		expect(connection).toMatchObject({ name: 'Sales', address: URL_A, tool: 'query' });
	});

	test('its token never comes back out, to a person or an agent', async () => {
		const { alice, a } = await world();
		await alice.action(api.connections.add, {
			workspaceId: a,
			name: 'Sales',
			url: `${URL_A}?key=in-the-address`,
			token: DB_TOKEN
		});
		const listed = JSON.stringify(await alice.query(api.connections.list, { workspaceId: a }));
		const agents = JSON.stringify(await alice.query(api.connections.agentList, { token: AGENT_A }));
		for (const shown of [listed, agents]) {
			expect(shown).not.toContain(DB_TOKEN);
			expect(shown).not.toContain('in-the-address');
		}
	});

	test('only the workspace reaches its connections; a workspace keeps at most twenty', async () => {
		const { alice, bob, a, b } = await world();
		const id = await alice.action(api.connections.add, {
			workspaceId: a,
			name: 'Sales',
			url: URL_A,
			token: DB_TOKEN
		});
		expect(await code(bob.query(api.connections.list, { workspaceId: a }))).toBe(
			'workspace_not_found'
		);
		expect(await code(bob.mutation(api.connections.remove, { connectionId: id }))).toBe(
			'connection_not_found'
		);
		expect(
			await code(bob.mutation(api.connections.setTool, { connectionId: id, tool: 'query' }))
		).toBe('connection_not_found');
		expect(
			await code(
				bob.action(api.connections.add, { workspaceId: a, name: 'x', url: URL_A, token: DB_TOKEN })
			)
		).toBe('workspace_not_found');
		expect(await bob.query(api.connections.list, { workspaceId: b })).toEqual([]);
		// Another tool than the server listed is refused.
		expect(
			await code(alice.mutation(api.connections.setTool, { connectionId: id, tool: 'drop' }))
		).toBe('query_tool_missing');
		const tools = [{ name: 'query', argument: 'sql' }];
		for (let i = 1; i < 20; i++) {
			await alice.mutation(internal.connections.insert, {
				workspaceId: a,
				name: `C${i}`,
				url: URL_A,
				tools
			});
		}
		expect(
			await code(
				alice.mutation(internal.connections.insert, {
					workspaceId: a,
					name: 'C20',
					url: URL_A,
					tools
				})
			)
		).toBe('connections_full');
		await alice.mutation(api.connections.remove, { connectionId: id });
		expect(await alice.query(api.connections.list, { workspaceId: a })).toHaveLength(19);
	});
});

describe('a card’s query', () => {
	async function dashboard() {
		const w = await world();
		const connection = await w.alice.action(api.connections.add, {
			workspaceId: w.a,
			name: 'Sales',
			url: URL_A,
			token: DB_TOKEN
		});
		const sql = 'select month, visits from traffic';
		const artifactId = await w.alice.mutation(api.artifacts.create, {
			workspaceId: w.a,
			title: 'Board',
			content: { kind: 'dashboard', schema: 2 },
			records: [card('card:q', { connection, sql })]
		});
		const ask = (o: { sql?: string; connection?: string; force?: boolean } = {}) =>
			w.alice.mutation(api.queries.request, {
				artifactId,
				card: 'card:q',
				connection: o.connection ?? connection,
				sql: o.sql ?? sql,
				force: o.force
			});
		const answer = () => w.alice.query(api.queries.result, { artifactId, card: 'card:q' });
		return { ...w, connection, sql, artifactId, ask, answer };
	}

	test('runs on the server, once however often it is asked for, and its answer is kept apart', async () => {
		const { ask, answer, settle, server, alice, artifactId } = await dashboard();
		expect(await answer()).toBeNull();
		expect(await ask()).toBe('running');
		expect(await ask()).toBe('running');
		expect((await answer())?.running).toBe(true);
		await settle();
		const kept = await answer();
		expect(kept?.running).toBe(false);
		expect(JSON.parse(kept!.rows!)).toEqual([
			['month', 'visits'],
			['Jan', 1200],
			['Feb', 1500]
		]);
		expect(server.calls).toEqual(['select month, visits from traffic']);
		// Fresh: asked again, nothing runs; asked for now (Run again), it runs, once.
		expect(await ask()).toBe('fresh');
		expect(await ask({ force: true })).toBe('running');
		expect(await ask({ force: true })).toBe('running');
		await settle();
		expect(server.calls).toHaveLength(2);
		// A run never changes the dashboard itself.
		const head = await alice.query(api.live.get, { artifactId });
		expect(head.rev).toBe(1);
	});

	test('the SQL that runs is the card’s as it is kept, and a changed query starts with no answer', async () => {
		const { ask, answer, settle, alice, artifactId, connection, server } = await dashboard();
		await ask();
		await settle();
		// A screen whose change has not reached the server yet is told so, and nothing runs.
		expect(await ask({ sql: 'select 1' })).toBe('behind');
		await alice.mutation(api.live.apply, {
			artifactId,
			put: [card('card:q', { connection, sql: 'select month from traffic' })],
			remove: []
		});
		expect(await ask({ sql: 'select month from traffic' })).toBe('running');
		const asked = await answer();
		expect([asked?.sql, asked?.rows, asked?.running]).toEqual([
			'select month from traffic',
			undefined,
			true
		]);
		await settle();
		expect(server.calls[server.calls.length - 1]).toBe('select month from traffic');
	});

	test('every failure is kept for the card with its code, and the next run starts over', async () => {
		const { ask, answer, settle, server, alice, bob, b, artifactId, connection } =
			await dashboard();
		server.answer = () => ({ error: 'ERROR: relation "traffic" does not exist' });
		await ask();
		await settle();
		expect((await answer())?.error).toEqual({
			code: 'query_failed',
			detail: 'ERROR: relation "traffic" does not exist'
		});
		// A retry right after a failure runs at once.
		server.answer = () => ({ rows: [{ n: 1 }] });
		server.token = 'rotated';
		expect(await ask({ force: true })).toBe('running');
		await settle();
		expect((await answer())?.error?.code).toBe('connection_token_refused');

		// A card that names a connection of another workspace runs through nothing.
		const theirs = await bob.action(api.connections.add, {
			workspaceId: b,
			name: 'Theirs',
			url: URL_A,
			token: 'rotated'
		});
		await alice.mutation(api.live.apply, {
			artifactId,
			put: [card('card:q', { connection: theirs, sql: 'select 1' })],
			remove: []
		});
		await ask({ connection: theirs, sql: 'select 1' });
		await settle();
		expect((await answer())?.error?.code).toBe('connection_not_found');

		// Back on its own connection, with its token right again, which is then removed.
		server.token = DB_TOKEN;
		await alice.mutation(api.live.apply, {
			artifactId,
			put: [card('card:q', { connection, sql: 'select 1' })],
			remove: []
		});
		await ask({ sql: 'select 1' });
		await settle();
		expect((await answer())?.rows).toBeDefined();
		// Removed, the card says so at once, without waiting for its next run.
		await alice.mutation(api.connections.remove, { connectionId: connection });
		expect((await answer())?.error?.code).toBe('connection_not_found');
		expect((await answer())?.rows).toBeUndefined();
		await ask({ sql: 'select 1', force: true });
		await settle();
		expect((await answer())?.error?.code).toBe('connection_not_found');
	});

	test('nobody outside the workspace reads an answer or asks for a run', async () => {
		const { bob, artifactId, connection, sql } = await dashboard();
		expect(await code(bob.query(api.queries.result, { artifactId, card: 'card:q' }))).toBe(
			'artifact_not_found'
		);
		expect(
			await code(bob.mutation(api.queries.request, { artifactId, card: 'card:q', connection, sql }))
		).toBe('artifact_not_found');
	});

	test('an agent runs a card’s query or tries one, and reads the answers', async () => {
		const { t, artifactId, connection, server } = await dashboard();
		const run = (args: object) => t.action(api.queries.agentRun, { token: AGENT_A, ...args });
		const tried = await run({ connection, sql: 'select month from traffic' });
		expect(JSON.parse(tried.rows)[0]).toEqual(['month', 'visits']);
		expect(await code(run({ connection, sql: 'delete from traffic' }))).toBe('query_not_read_only');
		expect(await code(run({ connection: 'nope', sql: 'select 1' }))).toBe('connection_not_found');
		expect(await code(run({ token: 'b'.repeat(40), connection, sql: 'select 1' }))).toBe(
			'token_invalid'
		);
		const ran = await run({ artifactId: artifactId as Id<'artifacts'>, card: 'card:q' });
		expect(ran.sql).toBe('select month, visits from traffic');
		const read = await t.query(api.queries.agentResults, { token: AGENT_A, artifactId });
		expect(read).toHaveLength(1);
		expect(read[0].answer.running).toBe(false);
		server.answer = () => ({ error: 'syntax error' });
		expect(await code(run({ artifactId, card: 'card:q' }))).toBe('query_failed');
		expect(await code(run({ artifactId, card: 'card:nope' }))).toBe('card_not_found');
		expect(await code(run({}))).toBe('argument_invalid');
	});
});
