import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, query, type MutationCtx } from './_generated/server';
import { recordText } from '../src/lib/kinds/text.ts';
import { requireMember } from './lib/auth';
import { artifactKind } from './schema';

/**
 * Finding a tile from ⌘K: by its title (a search index on the artifact row) and by the words
 * inside it (`searchTexts`, one row per artifact, gathered from its records by `refresh`).
 * Only what the caller's workspace holds, and nothing in the trash.
 */

/** How much of an artifact's words search keeps, in characters. */
const TEXT_LIMIT = 30_000;
/** Records read per step while the words are gathered. */
const STEP = 500;
/** How many tiles one search answers with. */
const HITS = 12;
/** A live artifact's words are gathered again this long after it started changing. */
export const REFRESH_DELAY_MS = 65_000;

/** Gathers an artifact's words again once its current burst of changes has settled. */
export async function scheduleRefresh(ctx: MutationCtx, artifactId: Id<'artifacts'>) {
	await ctx.scheduler.runAfter(REFRESH_DELAY_MS, internal.search.refresh, { artifactId });
}

/**
 * Reads an artifact's records step by step and keeps their words (the kind's text
 * projection, src/lib/kinds/text.ts) in its `searchTexts` row. Running it again only
 * rewrites the row with what is there now.
 */
export const refresh = internalMutation({
	args: {
		artifactId: v.id('artifacts'),
		after: v.optional(v.string()),
		text: v.optional(v.string())
	},
	returns: v.null(),
	handler: async (ctx, { artifactId, after, text = '' }) => {
		const artifact = await ctx.db.get('artifacts', artifactId);
		if (!artifact) return null; // deleted for good in the meantime
		const rows = await ctx.db
			.query('records')
			.withIndex('by_artifact_and_record', (q) =>
				after === undefined
					? q.eq('artifactId', artifactId)
					: q.eq('artifactId', artifactId).gt('recordId', after)
			)
			.take(STEP);
		let words = text;
		for (const row of rows) {
			if (words.length >= TEXT_LIMIT) break;
			const said = recordText(artifact.kind, row.json);
			if (said) words += (words ? '\n' : '') + said;
		}
		words = words.slice(0, TEXT_LIMIT);
		if (rows.length === STEP && words.length < TEXT_LIMIT) {
			await ctx.scheduler.runAfter(0, internal.search.refresh, {
				artifactId,
				after: rows[rows.length - 1].recordId,
				text: words
			});
			return null;
		}
		const row = await ctx.db
			.query('searchTexts')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
			.first();
		const fields = { text: words, updatedAt: Date.now() };
		if (row) await ctx.db.patch('searchTexts', row._id, fields);
		else {
			await ctx.db.insert('searchTexts', {
				artifactId,
				workspaceId: artifact.workspaceId,
				...fields
			});
		}
		return null;
	}
});

/**
 * Gathers the words of every artifact that has none yet (the ones made before search). Safe
 * to run again: an artifact that has its row is left alone. `npx convex run
 * search:backfill` once per deployment.
 */
export const backfill = internalMutation({
	args: { cursor: v.optional(v.union(v.string(), v.null())) },
	returns: v.object({ scheduled: v.number(), done: v.boolean() }),
	handler: async (ctx, { cursor }) => {
		const page = await ctx.db
			.query('artifacts')
			.paginate({ cursor: cursor ?? null, numItems: 100 });
		let scheduled = 0;
		for (const artifact of page.page) {
			const has = await ctx.db
				.query('searchTexts')
				.withIndex('by_artifact', (q) => q.eq('artifactId', artifact._id))
				.first();
			if (has) continue;
			await ctx.scheduler.runAfter(0, internal.search.refresh, { artifactId: artifact._id });
			scheduled++;
		}
		if (!page.isDone) {
			await ctx.scheduler.runAfter(0, internal.search.backfill, { cursor: page.continueCursor });
		}
		return { scheduled, done: page.isDone };
	}
});

/** The words around the first place the search's words appear, for the hit's second line. */
export function snippetOf(text: string, query: string): string | undefined {
	const lower = text.toLocaleLowerCase();
	let at = -1;
	for (const word of query.toLocaleLowerCase().split(/\s+/).filter(Boolean)) {
		const i = lower.indexOf(word);
		if (i !== -1 && (at === -1 || i < at)) at = i;
	}
	if (at === -1) return undefined;
	const start = Math.max(0, text.lastIndexOf('\n', at) + 1, at - 40);
	const lineEnd = text.indexOf('\n', at);
	const end = Math.min(text.length, lineEnd === -1 ? text.length : lineEnd, at + 90);
	const cut = text.slice(start, end).trim();
	return `${start > 0 && text[start - 1] !== '\n' ? '…' : ''}${cut}${end < text.length && text[end] !== '\n' ? '…' : ''}`;
}

const hit = v.object({
	id: v.id('artifacts'),
	kind: artifactKind,
	title: v.string(),
	project: v.optional(v.string()),
	/** Where the words were found inside, when the title does not hold them. */
	snippet: v.optional(v.string())
});

/**
 * The tiles of a workspace whose title or words match, title matches first, and its projects
 * whose name holds the search. Empty for an empty search (⌘K shows recent tiles then).
 */
export const find = query({
	args: { workspaceId: v.id('workspaces'), query: v.string() },
	returns: v.object({
		tiles: v.array(hit),
		projects: v.array(v.object({ id: v.id('projects'), name: v.string() }))
	}),
	handler: async (ctx, { workspaceId, query: asked }) => {
		await requireMember(ctx, workspaceId);
		const term = asked.trim().slice(0, 100);
		if (!term) return { tiles: [], projects: [] };

		const projects = await ctx.db
			.query('projects')
			.withIndex('by_workspace', (q) => q.eq('workspaceId', workspaceId))
			.take(200);
		const projectName = new Map(projects.map((p) => [p._id, p.name]));
		const toHit = (a: Doc<'artifacts'>, snippet?: string) => ({
			id: a._id,
			kind: a.kind,
			title: a.title,
			project: a.projectId && projectName.get(a.projectId),
			snippet
		});

		const byTitle = await ctx.db
			.query('artifacts')
			.withSearchIndex('search_title', (q) =>
				q.search('title', term).eq('workspaceId', workspaceId).eq('status', 'active')
			)
			.take(HITS);
		const tiles = byTitle.map((a) => toHit(a));
		const seen = new Set<Id<'artifacts'>>(byTitle.map((a) => a._id));
		const byText = await ctx.db
			.query('searchTexts')
			.withSearchIndex('search_text', (q) => q.search('text', term).eq('workspaceId', workspaceId))
			.take(HITS);
		for (const found of byText) {
			if (tiles.length >= HITS) break;
			if (seen.has(found.artifactId)) continue;
			const artifact = await ctx.db.get('artifacts', found.artifactId);
			if (!artifact || artifact.status !== 'active') continue;
			seen.add(artifact._id);
			tiles.push(toHit(artifact, snippetOf(found.text, term)));
		}

		const needle = term.toLocaleLowerCase();
		const named = projects
			.filter((p) => p.name.toLocaleLowerCase().includes(needle))
			.sort((a, b) => a.name.localeCompare(b.name))
			.slice(0, 5)
			.map((p) => ({ id: p._id, name: p.name }));
		return { tiles, projects: named };
	}
});
