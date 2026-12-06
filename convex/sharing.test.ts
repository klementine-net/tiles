/// <reference types="vite/client" />
import { recordsFromRows } from '@klementine/svelte-sheet/core';
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SAMPLES } from '../tests/picture-samples';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

/*
 * Sharing a tile by link, with the sharing service behind `fetch` (a made-up one that answers as
 * the real one does; share/e2e and e2e/sharing.e2e.ts use the real one): what leaves and what
 * stays, who may, the link's life, and every way the service can refuse.
 */

const modules = import.meta.glob(['./**/*.ts', './**/*.js', '!./**/*.test.ts', '!./**/*.d.ts']);
const ADDRESS = 'https://share.example';
const DAY = 24 * 60 * 60 * 1000;

type Sent = { kind: string; title: string; file: string };

/** The service: the copies it keeps, what it was asked, and how it fails when told to. */
function service() {
	const copies = new Map<string, { key: string; copy: Sent }>();
	const asked: string[] = [];
	let trouble: null | 'down' | { status: number; code: string } = null;
	let made = 0;
	const answer = (status: number, body?: unknown) =>
		new Response(body === undefined ? null : JSON.stringify(body), { status });
	const fetch = async (input: URL | string, init: RequestInit = {}) => {
		const url = new URL(input);
		const method = init.method ?? 'GET';
		asked.push(`${method} ${url.pathname}`);
		if (trouble === 'down') throw new TypeError('fetch failed');
		if (trouble) return answer(trouble.status, { code: trouble.code, detail: 'No.' });
		const copy = init.body ? (JSON.parse(String(init.body)) as Sent) : null;
		const told = new Headers(init.headers).get('authorization');
		if (method === 'POST') {
			made++;
			const [token, key] = [`token${made}`, `key${made}`];
			copies.set(token, { key, copy: copy! });
			return answer(201, {
				url: `${url.origin}/${token}`,
				token,
				key,
				madeAt: Date.now(),
				expiresAt: Date.now() + 30 * DAY
			});
		}
		const token = url.pathname.split('/').at(-1)!;
		const kept = copies.get(token);
		if (!kept) {
			return method === 'DELETE' ? answer(204) : answer(404, { code: 'tile_not_found' });
		}
		if (told !== `Bearer ${kept.key}`) return answer(403, { code: 'key_invalid' });
		if (method === 'DELETE') {
			copies.delete(token);
			return answer(204);
		}
		kept.copy = copy!;
		return answer(200, {
			url: `${url.origin}/${token}`,
			token,
			madeAt: Date.now(),
			expiresAt: Date.now() + 30 * DAY
		});
	};
	return {
		copies,
		asked,
		fetch,
		set trouble(next: typeof trouble) {
			trouble = next;
		}
	};
}

async function code(call: Promise<unknown>): Promise<string> {
	try {
		await call;
		return 'ok';
	} catch (e) {
		if (e instanceof ConvexError) return (e.data as { code: string }).code;
		throw e;
	}
}

const record = (value: { id: string } & Record<string, unknown>) => ({
	id: value.id,
	json: JSON.stringify(value)
});
const paragraph = (id: string, text: string, order = 'a0') =>
	record({ id, type: 'block', order, block: { type: 'paragraph', runs: [{ text }], text } });
const cells = (rows: string[][]) => recordsFromRows(rows).map((r) => record({ ...r }));

let server: ReturnType<typeof service>;
beforeEach(() => {
	vi.useFakeTimers();
	server = service();
	vi.stubGlobal('fetch', vi.fn(server.fetch));
	process.env.SHARE_URL = ADDRESS;
});
afterEach(() => {
	delete process.env.SHARE_URL;
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

const picture = () =>
	Uint8Array.from(atob(SAMPLES.webp), (c) => c.charCodeAt(0)).buffer as ArrayBuffer;

/** Two people in two workspaces, and one tile of Alice's. */
async function world(
	kind: 'document' | 'sheet' | 'slides' | 'dashboard' | 'page' = 'document',
	records: { id: string; json: string }[] = [paragraph('b1', 'Six pies')]
) {
	const t = convexTest(schema, modules);
	const alice = t.withIdentity({ tokenIdentifier: 'test|alice', name: 'Alice' });
	const bob = t.withIdentity({ tokenIdentifier: 'test|bob', name: 'Bob' });
	const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
	const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
	const create = async (title: string, k: typeof kind, put: typeof records) => {
		const id = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title,
			content: { kind: k, schema: 1 }
		});
		if (put.length) await alice.mutation(api.live.apply, { artifactId: id, put, remove: [] });
		return id;
	};
	const id = await create('Autumn menu', kind, records);
	const state = (artifactId: Id<'artifacts'> = id) =>
		alice.query(api.sharing.state, { artifactId });
	const make = (artifactId: Id<'artifacts'> = id) => alice.action(api.sharing.make, { artifactId });
	const stop = () => alice.action(api.sharing.stop, { artifactId: id });
	const pass = async (ms: number) => {
		vi.advanceTimersByTime(ms);
		await t.finishInProgressScheduledFunctions();
		vi.advanceTimersByTime(0);
		await t.finishInProgressScheduledFunctions();
	};
	return { t, alice, bob, a, b, id, create, state, make, stop, pass };
}

describe('a link', () => {
	test('is made on a press, follows the tile only on another, and keeps its address', async () => {
		const { alice, id, state, make } = await world();
		expect(await state()).toEqual({ to: 'share.example', link: null });
		expect(server.asked).toEqual([]);

		const { url } = await make();
		expect(url).toBe(`${ADDRESS}/token1`);
		expect(server.copies.get('token1')!.copy).toEqual({
			kind: 'document',
			title: 'Autumn menu',
			file: '# Autumn menu\n\nSix pies\n'
		});
		expect((await state()).link).toMatchObject({ url, changed: false });

		// What changes later stays here until it is sent.
		await alice.mutation(api.live.apply, {
			artifactId: id,
			put: [paragraph('b1', 'Seven pies')],
			remove: []
		});
		expect((await state()).link!.changed).toBe(true);
		expect(server.copies.get('token1')!.copy.file).toContain('Six');
		expect((await make()).url).toBe(url);
		expect(server.copies.get('token1')!.copy.file).toContain('Seven');
		expect((await state()).link!.changed).toBe(false);
		await alice.mutation(api.artifacts.rename, { artifactId: id, title: 'Winter menu' });
		expect((await state()).link!.changed).toBe(true);
		expect(server.asked).toEqual(['POST /api/tiles', 'PUT /api/tiles/token1']);
	});

	test('ends when someone stops sharing; the next one is another', async () => {
		const { state, make, stop } = await world();
		await make();
		await stop();
		expect(server.copies.size).toBe(0);
		expect((await state()).link).toBeNull();
		// Stopping what is not shared is nothing to do.
		await stop();
		expect(server.asked).toEqual(['POST /api/tiles', 'DELETE /api/tiles/token1']);
		expect((await make()).url).toBe(`${ADDRESS}/token2`);
	});

	test('is forgotten when its days are over, unless it was updated meanwhile', async () => {
		const { t, make, state } = await world();
		const over = () => t.mutation(internal.sharing.ranOut, { token: 'token1' });
		await make();
		vi.setSystemTime(Date.now() + 20 * DAY);
		await make();
		vi.setSystemTime(Date.now() + 11 * DAY);
		await over();
		expect((await state()).link, 'the days count from the update').not.toBeNull();
		vi.setSystemTime(Date.now() + 20 * DAY);
		// Not cleared yet, it is still no link any more: the next press makes a new one.
		expect((await make()).url).toBe(`${ADDRESS}/token2`);
		vi.setSystemTime(Date.now() + 31 * DAY);
		await t.mutation(internal.sharing.ranOut, { token: 'token2' });
		expect((await state()).link).toBeNull();
	});

	test('two made at the same moment: one stays, the other ends', async () => {
		const { make, state, pass } = await world();
		await Promise.all([make(), make()]);
		await pass(1);
		const { link } = await state();
		expect([...server.copies.keys()]).toEqual([link!.url.split('/').at(-1)]);
	});
});

describe('the trash', () => {
	test('a tile thrown away ends its link after a minute, also when the service is away', async () => {
		const { alice, id, make, pass } = await world();
		await make();
		server.trouble = 'down';
		await alice.mutation(api.artifacts.trash, { artifactId: id });
		await pass(30_000);
		expect(server.copies.size).toBe(1);
		await pass(31_000);
		expect(server.copies.size, 'it could not be reached').toBe(1);
		server.trouble = null;
		await pass(10 * 60_000);
		expect(server.copies.size).toBe(0);
	});

	test('thrown away while its copy is on the way, the copy does not stay', async () => {
		const { alice, id, make, pass } = await world();
		vi.stubGlobal('fetch', async (...asked: Parameters<typeof server.fetch>) => {
			const answer = await server.fetch(...asked);
			if (asked[1]?.method === 'POST') {
				await alice.mutation(api.artifacts.trash, { artifactId: id });
			}
			return answer;
		});
		await make();
		expect(server.copies.size).toBe(1);
		await pass(1);
		expect(server.copies.size).toBe(0);
		await alice.mutation(api.artifacts.restore, { artifactId: id });
		expect((await alice.query(api.sharing.state, { artifactId: id })).link).toBeNull();
	});

	test('taken back in time, the link is as it was', async () => {
		const { alice, id, make, state, pass } = await world();
		const { url } = await make();
		await alice.mutation(api.artifacts.trash, { artifactId: id });
		await alice.mutation(api.artifacts.restore, { artifactId: id });
		await pass(61_000);
		expect((await state()).link!.url).toBe(url);
		expect(server.copies.size).toBe(1);
	});
});

describe('what leaves', () => {
	test('a deck goes without its speaker notes, its chart with the rows it shows', async () => {
		const { create, make } = await world();
		const sheet = await create('Secret sheet', 'sheet', [
			...cells([
				['Week', 'Sold'],
				['36', '=40+2']
			])
		]);
		const deck = await create('Deck', 'slides', [
			record({
				id: 'slide:1',
				type: 'slide',
				order: 'a0',
				text: '# Hello',
				notes: 'secret: breathe',
				data: { as: 'bar', sheet, range: 'A1:B2' }
			})
		]);
		await make(deck);
		const { file } = server.copies.get('token1')!.copy;
		expect(file).toContain('"rows":[["Week","Sold"],[36,42]]');
		expect(file).not.toContain(sheet);
		expect(file).not.toMatch(/secret|A1:B2/i);
	});

	test('a dashboard goes with its numbers, never with where they come from', async () => {
		const { t, bob, a, b, create, make } = await world();
		const sheet = await create('Secret sheet', 'sheet', cells([['Sold'], ['7']]));
		const theirs = await bob.mutation(api.artifacts.create, {
			workspaceId: b,
			title: 'Theirs',
			content: { kind: 'sheet', schema: 1 }
		});
		await bob.mutation(api.live.apply, {
			artifactId: theirs,
			put: cells([['theirs-only']]),
			remove: []
		});
		const card = (n: number, data: unknown) =>
			record({
				id: `card:${n}`,
				type: 'card',
				order: `a${n}`,
				kind: 'stat',
				title: `Card ${n}`,
				width: 1,
				data
			});
		const query = { connection: 'secretconnection', sql: 'select secret from secrets' };
		const board = await create('Numbers', 'dashboard', [
			card(1, { sheet }),
			card(2, query),
			card(3, { sheet: theirs }),
			card(4, { ...query, sql: 'select other from secrets' })
		]);
		// The answer its second card shows, and one to SQL that no card has any more.
		await t.run(async (ctx) => {
			for (const [cardId, sql] of [
				['card:2', query.sql],
				['card:4', 'select old from secrets']
			]) {
				await ctx.db.insert('queryResults', {
					workspaceId: a,
					artifactId: board,
					cardId,
					connectionId: query.connection,
					sql,
					ranAt: 1,
					rows: JSON.stringify([['Answer'], [sql === query.sql ? 12 : 99]]),
					cut: 3
				});
			}
		});
		await make(board);
		const copy = server.copies.get('token1')!.copy;
		const { cards } = JSON.parse(copy.file) as {
			cards: { rows?: unknown; cut?: number }[];
		};
		expect(cards.map(({ rows, cut }) => ({ rows, cut }))).toEqual([
			{ rows: [['Sold'], [7]], cut: undefined },
			{ rows: [['Answer'], [12]], cut: 3 },
			{ rows: undefined, cut: undefined },
			{ rows: undefined, cut: undefined }
		]);
		expect(JSON.stringify(copy)).not.toMatch(/secret|theirs/i);
		expect(JSON.stringify(copy)).not.toContain(sheet);
	});
});

describe('who may', () => {
	test('nobody of another workspace sees, makes or ends a link, and the key is told to no one', async () => {
		const { t, bob, id, make, state } = await world();
		await make();
		for (const one of [bob, t]) {
			const refused = one === t ? 'unauthenticated' : 'artifact_not_found';
			const codes = [
				await code(one.query(api.sharing.state, { artifactId: id })),
				await code(one.action(api.sharing.make, { artifactId: id })),
				await code(one.action(api.sharing.stop, { artifactId: id }))
			];
			expect(codes.every((c) => c === 'artifact_not_found' || c === refused)).toBe(true);
		}
		expect(server.copies.size).toBe(1);
		expect(JSON.stringify([await state(), await make()])).not.toContain('key1');
	});

	test('a page goes with what people entered in it, and with nothing about them beside', async () => {
		const { make, state } = await world('page', [
			record({ id: 'source:main', type: 'source', html: '<h1>Poll</h1>' }),
			record({
				id: 'item:votes:k1',
				type: 'item',
				collection: 'votes',
				key: 'k1',
				value: { choice: 'Soup' }
			})
		]);
		expect((await state()).to).toBe('share.example');
		await make();
		const { copy } = [...server.copies.values()][0];
		expect(copy.kind).toBe('page');
		expect(JSON.parse(copy.file)).toEqual({
			format: 'tiles-page',
			title: 'Autumn menu',
			version: 1,
			html: '<h1>Poll</h1>',
			data: { votes: { k1: { choice: 'Soup' } } }
		});
		expect(copy.file).not.toContain('Alice');
	});

	test('a copy brings the tile’s own pictures, and no others', async () => {
		const { alice, a, bob, b, create, t } = await world();
		const mine = await alice.action(api.pictures.add, { workspaceId: a, data: picture() });
		const theirs = await bob.action(api.pictures.add, { workspaceId: b, data: picture() });
		const block = (id: string, ref: string, order: string) =>
			record({
				id,
				type: 'block',
				order,
				block: { type: 'picture', picture: ref, runs: [{ text: id }], text: id }
			});
		const id = await create('Pictured', 'document', [
			block('Mine', mine, 'a0'),
			block('Again', mine, 'a1'),
			block('Theirs', theirs, 'a2')
		]);
		await alice.action(api.sharing.make, { artifactId: id });
		const { copy } = [...server.copies.values()][0];
		expect(copy.file).toContain('![Mine][picture-1]');
		expect(copy.file).toContain('![Again][picture-1]');
		expect(copy.file.match(/data:image\/webp;base64,/g)).toHaveLength(1);
		// Another workspace's picture is a name that says nothing.
		expect(copy.file).toContain(`![Theirs](${theirs})`);
		// Too many of them: told before anything is sent.
		await t.run(async (ctx) => {
			for (const p of await ctx.db.query('pictures').collect()) {
				await ctx.db.patch('pictures', p._id, { size: 4_900_000 });
			}
		});
		const asked = server.asked.length;
		expect(await code(alice.action(api.sharing.make, { artifactId: id }))).toBe('share_too_large');
		expect(server.asked.length).toBe(asked);
	});

	test('without an address there is nothing to press and nothing is sent', async () => {
		process.env.SHARE_URL = 'off';
		const { state, make } = await world();
		expect(await state()).toEqual({ to: null, link: null });
		expect(await code(make())).toBe('share_off');
		expect(server.asked).toEqual([]);
	});

	test('a link made before sharing was turned off can still be ended', async () => {
		const { state, make, stop } = await world();
		await make();
		process.env.SHARE_URL = 'off';
		expect((await state()).link).not.toBeNull();
		// Nothing leaves any more, not even the tile as it is now behind the old link.
		const asked = server.asked.length;
		expect(await code(make())).toBe('share_off');
		expect(server.asked.length).toBe(asked);
		await stop();
		expect(server.copies.size).toBe(0);
	});
});

describe('a refusal', () => {
	test('each of the service’s has a code of this app, and nothing is remembered', async () => {
		const { state, make } = await world();
		for (const [trouble, expected] of [
			['down', 'share_unreachable'],
			[{ status: 500, code: 'internal' }, 'share_unreachable'],
			[{ status: 502, code: '' }, 'share_unreachable'],
			[{ status: 429, code: 'rate_limited' }, 'share_busy'],
			[{ status: 503, code: 'sharing_paused' }, 'share_busy'],
			[{ status: 507, code: 'storage_full' }, 'share_busy'],
			[{ status: 503, code: 'day_used_up' }, 'share_busy'],
			[{ status: 413, code: 'tile_too_large' }, 'share_too_large'],
			[{ status: 400, code: 'tile_invalid' }, 'share_refused'],
			[{ status: 400, code: 'kind_unknown' }, 'share_refused']
		] as const) {
			server.trouble = trouble;
			expect(await code(make()), JSON.stringify(trouble)).toBe(expected);
			expect((await state()).link).toBeNull();
		}
	});

	test('a link that is dead at the service is forgotten, and the next press makes a new one', async () => {
		const { state, make } = await world();
		await make();
		server.copies.clear();
		expect(await code(make())).toBe('share_gone');
		expect((await state()).link).toBeNull();
		expect((await make()).url).toBe(`${ADDRESS}/token2`);
	});

	test('when a link cannot be ended, it is still there to be ended', async () => {
		const { state, make, stop } = await world();
		await make();
		server.trouble = 'down';
		expect(await code(stop())).toBe('share_unreachable');
		expect((await state()).link).not.toBeNull();
	});

	test('a tile larger than a file may be is refused here', async () => {
		const long = 'word '.repeat(3_900);
		const { make } = await world(
			'document',
			Array.from({ length: 270 }, (_, i) =>
				paragraph(`b${i}`, long, `a${String(i).padStart(3, '0')}x`)
			)
		);
		expect(await code(make())).toBe('share_too_large');
		expect(server.asked).toEqual([]);
	});

	test('an answer that names another address is not taken', async () => {
		const { make } = await world();
		vi.stubGlobal('fetch', async () =>
			Response.json({
				url: 'https://elsewhere.example/x',
				token: 'x',
				key: 'x',
				madeAt: 1,
				expiresAt: 2
			})
		);
		expect(await code(make())).toBe('share_unreachable');
	});
});
