/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

/*
 * The frame's rules, with two people in two workspaces (the browser has one dev identity, so
 * this is where the walls between workspaces are proven): who reaches what, where things are
 * filed, the trash, copies, and that a live write leaves the row lists read alone.
 */

const modules = import.meta.glob(['./**/*.ts', './**/*.js', '!./**/*.test.ts', '!./**/*.d.ts']);

/** The error code a call fails with, or 'ok'. */
async function code(call: Promise<unknown>): Promise<string> {
	try {
		await call;
		return 'ok';
	} catch (e) {
		if (e instanceof ConvexError) return (e.data as { code: string }).code;
		throw e;
	}
}

const TOKEN_A = 'a'.repeat(40);
const TOKEN_B = 'b'.repeat(40);
/** A new, empty document (its paragraphs are records; `paragraph` makes one). */
const doc = (_text?: string) => ({ kind: 'document' as const, schema: 1 });
/** One paragraph of a document, as a record. */
const paragraph = (id: string, text: string, order = 'a0') => ({
	id,
	json: JSON.stringify({
		id,
		type: 'block',
		order,
		block: { type: 'paragraph', runs: [{ text }], text }
	})
});
const shape = (id: string) => ({ id, json: JSON.stringify({ id, type: 'shape' }) });

/** Two people, each in a workspace of their own, each with one agent token. */
async function world() {
	const t = convexTest(schema, modules);
	const alice = t.withIdentity({ tokenIdentifier: 'test|alice', name: 'Alice' });
	const bob = t.withIdentity({ tokenIdentifier: 'test|bob', name: 'Bob' });
	const a = (await alice.mutation(api.account.ensure, {})).workspaceId;
	const b = (await bob.mutation(api.account.ensure, {})).workspaceId;
	await alice.mutation(api.tokens.create, { workspaceId: a, name: 'Agent A', token: TOKEN_A });
	await bob.mutation(api.tokens.create, { workspaceId: b, name: 'Agent B', token: TOKEN_B });
	return { t, alice, bob, a, b };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('walls between workspaces', () => {
	test('a person reaches nothing of another workspace', async () => {
		const { alice, bob, a, b } = await world();
		const theirs = await bob.mutation(api.artifacts.create, {
			workspaceId: b,
			title: 'Theirs',
			content: doc('secret')
		});
		const theirBoard = await bob.mutation(api.artifacts.create, {
			workspaceId: b,
			title: 'Their board',
			content: { kind: 'board', schema: 1 }
		});
		const theirProject = await bob.mutation(api.projects.create, { workspaceId: b, name: 'P' });
		const mine = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title: 'Mine',
			content: doc('mine')
		});

		// lists and single reads
		expect(await code(alice.query(api.artifacts.list, { workspaceId: b }))).toBe(
			'workspace_not_found'
		);
		expect(await code(alice.query(api.artifacts.templates, { workspaceId: b }))).toBe(
			'workspace_not_found'
		);
		expect(await code(alice.query(api.projects.list, { workspaceId: b }))).toBe(
			'workspace_not_found'
		);
		expect(await code(alice.query(api.artifacts.head, { artifactId: theirs }))).toBe(
			'artifact_not_found'
		);
		expect(await code(alice.query(api.live.get, { artifactId: theirs }))).toBe(
			'artifact_not_found'
		);
		expect(await code(alice.query(api.live.get, { artifactId: theirBoard }))).toBe(
			'artifact_not_found'
		);
		expect(await code(alice.query(api.live.records, { artifactId: theirBoard }))).toBe(
			'artifact_not_found'
		);
		expect(await code(alice.query(api.notes.list, { artifactId: theirs }))).toBe(
			'artifact_not_found'
		);
		expect(await code(alice.query(api.projects.get, { projectId: theirProject }))).toBe(
			'project_not_found'
		);

		// writes
		expect(
			await code(
				alice.mutation(api.artifacts.create, { workspaceId: b, title: 'X', content: doc('x') })
			)
		).toBe('workspace_not_found');
		expect(await code(alice.mutation(api.projects.create, { workspaceId: b, name: 'X' }))).toBe(
			'workspace_not_found'
		);
		expect(
			await code(alice.mutation(api.artifacts.rename, { artifactId: theirs, title: 'X' }))
		).toBe('artifact_not_found');
		expect(await code(alice.mutation(api.artifacts.trash, { artifactId: theirs }))).toBe(
			'artifact_not_found'
		);
		expect(await code(alice.mutation(api.artifacts.restore, { artifactId: theirs }))).toBe(
			'artifact_not_found'
		);
		expect(
			await code(alice.mutation(api.artifacts.move, { artifactId: theirs, projectId: null }))
		).toBe('artifact_not_found');
		expect(
			await code(
				alice.mutation(api.live.apply, { artifactId: theirBoard, put: [shape('s1')], remove: [] })
			)
		).toBe('artifact_not_found');
		expect(
			await code(alice.mutation(api.projects.rename, { projectId: theirProject, name: 'X' }))
		).toBe('project_not_found');
		expect(await code(alice.mutation(api.projects.remove, { projectId: theirProject }))).toBe(
			'project_not_found'
		);

		// copying someone else's artifact would be reading it
		expect(
			await code(alice.mutation(api.artifacts.copy, { artifactId: theirs, as: 'artifact' }))
		).toBe('artifact_not_found');
		expect(
			await code(alice.mutation(api.artifacts.copy, { artifactId: theirBoard, as: 'template' }))
		).toBe('artifact_not_found');

		// filing my things in their project
		for (const call of [
			alice.mutation(api.artifacts.create, {
				workspaceId: a,
				projectId: theirProject,
				title: 'X',
				content: doc('x')
			}),
			alice.mutation(api.artifacts.move, { artifactId: mine, projectId: theirProject }),
			alice.mutation(api.artifacts.copy, {
				artifactId: mine,
				as: 'artifact',
				projectId: theirProject
			}),
			alice.query(api.artifacts.list, { workspaceId: a, projectId: theirProject })
		]) {
			expect(await code(call)).toBe('project_not_found');
		}

		// nothing of theirs moved
		expect((await bob.query(api.artifacts.list, { workspaceId: b })).map((r) => r.title)).toEqual([
			'Their board',
			'Theirs'
		]);
		expect((await alice.query(api.artifacts.list, { workspaceId: a })).length).toBe(1);
	});

	test('an agent reaches nothing of another workspace', async () => {
		const { bob, b } = await world();
		const theirs = await bob.mutation(api.artifacts.create, {
			workspaceId: b,
			title: 'Theirs',
			content: doc('secret')
		});
		const theirBoard = await bob.mutation(api.artifacts.create, {
			workspaceId: b,
			title: 'Their board',
			content: { kind: 'board', schema: 1 }
		});
		const theirProject = await bob.mutation(api.projects.create, { workspaceId: b, name: 'P' });
		const { t } = { t: bob };

		expect(
			await code(
				t.query(api.agent.liveRead, { token: TOKEN_A, artifactId: theirs, kind: 'document' })
			)
		).toBe('artifact_not_found');
		expect(await code(t.query(api.agent.results, { token: TOKEN_A, artifactId: theirs }))).toBe(
			'artifact_not_found'
		);
		expect(
			await code(
				t.query(api.agent.liveRead, { token: TOKEN_A, artifactId: theirBoard, kind: 'board' })
			)
		).toBe('artifact_not_found');
		expect(
			await code(
				t.mutation(api.agent.liveWrite, {
					token: TOKEN_A,
					artifactId: theirBoard,
					kind: 'board',
					baseRev: 0,
					put: [shape('s1')],
					remove: [],
					existing: []
				})
			)
		).toBe('artifact_not_found');
		expect(
			await code(
				t.mutation(api.agent.liveWrite, {
					token: TOKEN_A,
					artifactId: theirs,
					kind: 'document',
					baseRev: 0,
					put: [paragraph('p1', 'x')],
					remove: [],
					existing: []
				})
			)
		).toBe('artifact_not_found');
		expect(
			await code(
				t.mutation(api.agent.liveCreate, {
					token: TOKEN_A,
					kind: 'document',
					title: 'X',
					records: [paragraph('p1', 'x')],
					schema: 1,
					projectId: theirProject
				})
			)
		).toBe('project_not_found');
		expect(
			await code(
				t.mutation(api.agent.liveCreate, {
					token: TOKEN_A,
					kind: 'board',
					title: 'X',
					records: [],
					schema: 1,
					projectId: theirProject
				})
			)
		).toBe('project_not_found');
		expect((await t.query(api.agent.list, { token: TOKEN_A })).length).toBe(0);
		expect(await code(t.query(api.agent.list, { token: 'x'.repeat(40) }))).toBe('token_invalid');
	});

	test('nobody signed in reaches nothing', async () => {
		const { t, alice, a } = await world();
		const mine = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title: 'Mine',
			content: doc('mine')
		});
		expect(await code(t.query(api.artifacts.list, { workspaceId: a }))).toBe('unauthenticated');
		expect(await code(t.query(api.artifacts.head, { artifactId: mine }))).toBe(
			'artifact_not_found'
		);
		expect(await code(t.query(api.artifacts.head, { artifactId: 'not-an-id' }))).toBe(
			'artifact_not_found'
		);
	});
});

describe('filing', () => {
	test('an artifact is loose or in one project; a removed project leaves its artifacts', async () => {
		const { alice, a } = await world();
		const project = await alice.mutation(api.projects.create, { workspaceId: a, name: ' Launch ' });
		const filed = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			projectId: project,
			title: 'Filed',
			content: { kind: 'sheet', schema: 1 }
		});
		const loose = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title: 'Loose',
			content: doc('x')
		});
		expect(await alice.query(api.projects.list, { workspaceId: a })).toEqual([
			{ id: project, name: 'Launch' }
		]);
		const inProject = () => alice.query(api.artifacts.list, { workspaceId: a, projectId: project });
		expect((await inProject()).map((r) => r.id)).toEqual([filed]);
		expect((await alice.query(api.artifacts.list, { workspaceId: a })).length).toBe(2);

		await alice.mutation(api.artifacts.move, { artifactId: loose, projectId: project });
		expect((await inProject()).length).toBe(2);
		await alice.mutation(api.artifacts.move, { artifactId: loose, projectId: null });
		expect((await inProject()).map((r) => r.id)).toEqual([filed]);
		expect((await alice.query(api.artifacts.head, { artifactId: filed })).project).toEqual({
			id: project,
			name: 'Launch'
		});

		await alice.mutation(api.projects.remove, { projectId: project });
		expect(await alice.query(api.projects.list, { workspaceId: a })).toEqual([]);
		const all = await alice.query(api.artifacts.list, { workspaceId: a });
		expect(all.length).toBe(2);
		expect(all.every((r) => r.projectId === undefined)).toBe(true);
	});

	test('names and titles are trimmed and bounded', async () => {
		const { alice, a } = await world();
		expect(await code(alice.mutation(api.projects.create, { workspaceId: a, name: '  ' }))).toBe(
			'name_invalid'
		);
		expect(
			await code(alice.mutation(api.projects.create, { workspaceId: a, name: 'x'.repeat(61) }))
		).toBe('name_invalid');
		expect(
			await code(
				alice.mutation(api.artifacts.create, { workspaceId: a, title: ' ', content: doc('x') })
			)
		).toBe('title_invalid');
		const id = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title: '  Plan  ',
			content: doc('x')
		});
		expect((await alice.query(api.artifacts.head, { artifactId: id })).title).toBe('Plan');
		expect(
			await code(alice.mutation(api.artifacts.rename, { artifactId: id, title: 'x'.repeat(201) }))
		).toBe('title_invalid');
		await alice.mutation(api.artifacts.rename, { artifactId: id, title: 'Plan B' });
		expect((await alice.query(api.artifacts.head, { artifactId: id })).title).toBe('Plan B');
	});
});

describe('trash', () => {
	test('a trashed artifact is nowhere until it is restored', async () => {
		const { alice, a } = await world();
		const project = await alice.mutation(api.projects.create, { workspaceId: a, name: 'P' });
		const id = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			projectId: project,
			title: 'Doc',
			content: doc('x')
		});
		await alice.mutation(api.artifacts.trash, { artifactId: id });
		await alice.mutation(api.artifacts.trash, { artifactId: id });
		expect(await alice.query(api.artifacts.list, { workspaceId: a })).toEqual([]);
		expect(await code(alice.query(api.artifacts.head, { artifactId: id }))).toBe(
			'artifact_not_found'
		);
		expect(await code(alice.query(api.live.get, { artifactId: id }))).toBe('artifact_not_found');
		expect(
			await code(
				alice.query(api.agent.liveRead, { token: TOKEN_A, artifactId: id, kind: 'document' })
			)
		).toBe('artifact_not_found');
		expect((await alice.query(api.agent.list, { token: TOKEN_A })).length).toBe(0);

		await alice.mutation(api.artifacts.restore, { artifactId: id });
		await alice.mutation(api.artifacts.restore, { artifactId: id });
		const rows = await alice.query(api.artifacts.list, { workspaceId: a, projectId: project });
		expect(rows.map((r) => r.id)).toEqual([id]);
	});

	test('a restored artifact whose project is gone comes back loose; a template comes back a template', async () => {
		const { alice, a } = await world();
		const project = await alice.mutation(api.projects.create, { workspaceId: a, name: 'P' });
		const id = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			projectId: project,
			title: 'Doc',
			content: doc('x')
		});
		const template = await alice.mutation(api.artifacts.copy, { artifactId: id, as: 'template' });
		await alice.mutation(api.artifacts.trash, { artifactId: id });
		await alice.mutation(api.artifacts.trash, { artifactId: template });
		expect(await alice.query(api.artifacts.templates, { workspaceId: a })).toEqual([]);
		await alice.mutation(api.projects.remove, { projectId: project });

		await alice.mutation(api.artifacts.restore, { artifactId: id });
		await alice.mutation(api.artifacts.restore, { artifactId: template });
		const rows = await alice.query(api.artifacts.list, { workspaceId: a });
		expect(rows.map((r) => [r.id, r.projectId])).toEqual([[id, undefined]]);
		expect(
			(await alice.query(api.artifacts.templates, { workspaceId: a })).map((r) => r.id)
		).toEqual([template]);
	});
});

describe('copies and templates', () => {
	test('a template is offered in the band, not in the lists, and never filed', async () => {
		const { alice, a } = await world();
		const project = await alice.mutation(api.projects.create, { workspaceId: a, name: 'P' });
		const source = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			projectId: project,
			title: 'Retro',
			content: doc()
		});
		await alice.mutation(api.live.apply, {
			artifactId: source,
			put: [paragraph('p1', 'What went well')],
			remove: []
		});
		const template = await alice.mutation(api.artifacts.copy, {
			artifactId: source,
			as: 'template'
		});
		expect(await alice.query(api.artifacts.templates, { workspaceId: a })).toEqual([
			{ id: template, kind: 'document', title: 'Retro' }
		]);
		expect((await alice.query(api.artifacts.list, { workspaceId: a })).map((r) => r.id)).toEqual([
			source
		]);
		expect((await alice.query(api.artifacts.head, { artifactId: template })).template).toBe(true);
		expect(
			await code(alice.mutation(api.artifacts.move, { artifactId: template, projectId: project }))
		).toBe('template_has_no_project');

		const made = await alice.mutation(api.artifacts.copy, {
			artifactId: template,
			as: 'artifact',
			projectId: project,
			title: 'Retro, week 46'
		});
		const got = await alice.query(api.live.get, { artifactId: made });
		const records = await alice.query(api.live.records, { artifactId: made });
		expect([
			got.title,
			got.kind,
			records.records.map((r) => JSON.parse(r.json).block.text)
		]).toEqual(['Retro, week 46', 'document', ['What went well']]);
		expect(
			(await alice.query(api.artifacts.list, { workspaceId: a, projectId: project })).length
		).toBe(2);
	});

	test('a live copy carries every record, also when it takes several steps', async () => {
		const { t, alice, a } = await world();
		const source = await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title: 'Board',
			content: { kind: 'board', schema: 7 }
		});
		// 1,300 records: more than one step of a copy holds (500).
		for (let from = 0; from < 1300; from += 650) {
			await alice.mutation(api.live.apply, {
				artifactId: source,
				put: Array.from({ length: 650 }, (_, i) =>
					shape(`shape:${String(from + i).padStart(5, '0')}`)
				),
				remove: []
			});
		}
		const made = await alice.mutation(api.artifacts.copy, { artifactId: source, as: 'artifact' });
		await t.finishAllScheduledFunctions(vi.runAllTimers);

		const copy = await alice.query(api.live.records, { artifactId: made });
		const original = await alice.query(api.live.records, { artifactId: source });
		expect(copy.records.length).toBe(1300);
		expect(copy.records.map((r) => [r.id, r.json])).toEqual(
			original.records.map((r) => [r.id, r.json])
		);
		const head = await t.run((ctx) =>
			ctx.db
				.query('heads')
				.withIndex('by_artifact', (q) => q.eq('artifactId', made))
				.unique()
		);
		expect([head?.recordCount, head?.schema, head?.rev]).toEqual([1300, 7, 3]);
		// The copy is its own thing: a change to it leaves the source alone.
		await alice.mutation(api.live.apply, {
			artifactId: made,
			put: [],
			remove: ['shape:00000']
		});
		expect((await alice.query(api.live.records, { artifactId: source })).records.length).toBe(1300);
	});
});

describe('the row lists read', () => {
	test('a live write moves the head, and the artifact row at most once a minute', async () => {
		const { t, alice, a } = await world();
		const id = (await alice.mutation(api.artifacts.create, {
			workspaceId: a,
			title: 'Sheet',
			content: { kind: 'sheet', schema: 1 }
		})) as Id<'artifacts'>;
		const updatedAt = async () => (await t.run((ctx) => ctx.db.get('artifacts', id)))!.updatedAt;
		const created = await updatedAt();
		const cell = (input: string) => ({
			id: 'cell:A1',
			json: JSON.stringify({ id: 'cell:A1', type: 'cell', input })
		});
		const write = (input: string) =>
			alice.mutation(api.live.apply, { artifactId: id, put: [cell(input)], remove: [] });

		// Seconds after it was made: the head moves, the row lists read does not.
		expect(await write('1')).toBe(1);
		expect(await updatedAt()).toBe(created);
		expect((await alice.query(api.live.get, { artifactId: id })).changedBy).toEqual({
			kind: 'person',
			name: 'Alice'
		});

		// More than a minute after the row last moved: this write moves it.
		const longAgo = created - 61_000;
		await t.run((ctx) => ctx.db.patch('artifacts', id, { updatedAt: longAgo }));
		expect(await write('2')).toBe(2);
		expect(await updatedAt()).toBeGreaterThanOrEqual(created);
		// And the next one, right after, leaves it again.
		const moved = await updatedAt();
		expect(await write('3')).toBe(3);
		expect(await updatedAt()).toBe(moved);
	});

	test('an agent creates and writes; the list names who made what', async () => {
		const { t, alice, a } = await world();
		const project = await alice.mutation(api.projects.create, { workspaceId: a, name: 'P' });
		const { artifactId, rev } = await t.mutation(api.agent.liveCreate, {
			token: TOKEN_A,
			kind: 'board',
			title: 'From an agent',
			records: [shape('s1')],
			schema: 1,
			projectId: project
		});
		expect(rev).toBe(1);
		const read = await t.query(api.agent.liveRead, { token: TOKEN_A, artifactId, kind: 'board' });
		expect([read.rev, read.records.length]).toEqual([1, 1]);
		expect(
			(await alice.query(api.artifacts.list, { workspaceId: a, projectId: project })).map(
				(r) => r.title
			)
		).toEqual(['From an agent']);
		// A stale write to a record that changed since is refused, an unrelated one goes through.
		await alice.mutation(api.live.apply, { artifactId, put: [shape('s2')], remove: [] });
		expect(
			await code(
				t.mutation(api.agent.liveWrite, {
					token: TOKEN_A,
					artifactId,
					kind: 'board',
					baseRev: 1,
					put: [shape('s2')],
					remove: [],
					existing: []
				})
			)
		).toBe('changed_while_writing');
		expect(
			(
				await t.mutation(api.agent.liveWrite, {
					token: TOKEN_A,
					artifactId,
					kind: 'board',
					baseRev: 1,
					put: [shape('s1')],
					remove: [],
					existing: ['s1']
				})
			).rev
		).toBe(3);
	});
});
