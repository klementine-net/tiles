/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KIND_IDS, RECORD_TYPES } from '../src/lib/kinds/records';
import { api } from './_generated/api';
import schema from './schema';

/*
 * Every kind in the data layer, driven from the kinds' own list (src/lib/kinds/records.ts), so
 * a kind that is added is checked without a line here: a person starts one, it keeps records
 * of its own types and refuses any other, and its words are found by search.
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

async function world() {
	const t = convexTest(schema, modules);
	const alice = t.withIdentity({ tokenIdentifier: 'test|alice', name: 'Alice' });
	const workspaceId = (await alice.mutation(api.account.ensure, {})).workspaceId;
	return { t, alice, workspaceId };
}

const record = (id: string, type: string, rest: object = {}) => ({
	id,
	json: JSON.stringify({ id, type, ...rest })
});

describe('every kind', () => {
	for (const kind of KIND_IDS) {
		test(`a ${kind} keeps its own record types and refuses any other`, async () => {
			const { alice, workspaceId } = await world();
			const artifactId = await alice.mutation(api.artifacts.create, {
				workspaceId,
				title: `A ${kind}`,
				content: { kind, schema: 1 }
			});
			expect((await alice.query(api.live.get, { artifactId })).kind).toBe(kind);
			for (const type of RECORD_TYPES[kind]) {
				const put = [record(`${type}:one`, type)];
				expect(await code(alice.mutation(api.live.apply, { artifactId, put, remove: [] }))).toBe(
					'ok'
				);
			}
			const foreign = [record('alien:one', 'alien')];
			expect(
				await code(alice.mutation(api.live.apply, { artifactId, put: foreign, remove: [] }))
			).toBe('record_invalid');
			expect((await alice.query(api.live.records, { artifactId })).records.length).toBe(
				RECORD_TYPES[kind].length
			);
		});
	}
});

describe('search', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	test('a dashboard is found by a card’s title and by a text card’s words', async () => {
		const { t, alice, workspaceId } = await world();
		const artifactId = await alice.mutation(api.artifacts.create, {
			workspaceId,
			title: 'Numbers',
			content: { kind: 'dashboard', schema: 2 },
			records: [
				record('card:a', 'card', {
					kind: 'bar',
					title: 'Harvest by orchard',
					order: 'a0',
					width: 2,
					data: { sheet: 'abc' }
				}),
				record('card:b', 'card', {
					kind: 'text',
					title: 'Note',
					order: 'a1',
					width: 1,
					text: 'Quince hill picks first'
				})
			]
		});
		// Its words are read a moment after the write.
		await t.finishAllScheduledFunctions(vi.runAllTimers);
		for (const query of ['harvest', 'quince']) {
			const { tiles } = await alice.query(api.search.find, { workspaceId, query });
			expect(tiles.map((tile) => tile.id)).toEqual([artifactId]);
		}
	});
});
