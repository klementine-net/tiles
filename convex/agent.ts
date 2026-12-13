import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { mutation, query, type QueryCtx } from './_generated/server';
import { projectIn, tokenArtifact as artifactOfToken } from './lib/access';
import { requireToken } from './lib/auth';
import { pointOf } from '../src/lib/comments/place';
import { relocate } from '../src/lib/kinds/document/anchors';
import { documentBlocks } from './lib/documents';
import { actorName, liveOf, readRecords, rowsById, startLive, writeRecords } from './lib/live';
import { fail } from './lib/errors';
import {
	addReply,
	cleanNoteText,
	numberThreads,
	shownNotes,
	threadNumbers,
	threadStatus,
	threadStatusValue,
	writerOf
} from './notes';
import { artifactKind, liveKind } from './schema';

/**
 * The agent's side, called by the web app's MCP endpoint (src/lib/server/agent.ts) with the
 * agent's token. A token acts for one workspace and sees only that workspace's artifacts
 * (lib/access.ts).
 */

/**
 * An artifact of the token's workspace, named in plain text, not an id: one an agent made up is
 * a tile that is not there.
 */
async function reached(ctx: QueryCtx, tok: Doc<'tokens'>, artifactId: string) {
	const id = ctx.db.normalizeId('artifacts', artifactId);
	if (!id) throw fail('artifact_not_found', 'No such artifact in this workspace.');
	return artifactOfToken(ctx, tok, id);
}

/** Who wrote each of these notes: a person's name, or the name of an agent's token. */
async function writerNames(ctx: QueryCtx, notes: Doc<'notes'>[]) {
	const key = (note: Doc<'notes'>) => note.tokenId ?? note.authorId ?? '';
	const names = new Map<string, { name: string; agent: boolean }>();
	for (const note of notes) {
		if (names.has(key(note))) continue;
		const who = await actorName(ctx, writerOf(note));
		if (who) names.set(key(note), { name: who.name, agent: who.kind === 'agent' });
	}
	return (note: Doc<'notes'>) => names.get(key(note)) ?? { name: 'Someone', agent: false };
}

/** A thread on a passage of a document. */
type PassageNote = Doc<'notes'> & { anchor: NonNullable<Doc<'notes'>['anchor']> };

/**
 * The threads on a document's passages, in reading order, with the quoted text inline. Each
 * thread is a root note with its `replies` (oldest first); replies never appear at the top
 * level. A thread whose passage is no longer in the document is `detached`: it keeps the words
 * it quoted. A thread on a thing of the document or on the whole of it is left out here:
 * `noteThreads` has every thread of a tile.
 */
export const results = query({
	args: { token: v.string(), artifactId: v.id('artifacts') },
	handler: async (ctx, { token, artifactId }) => {
		const tok = await requireToken(ctx, token);
		const { artifact, head } = await liveOf(
			ctx,
			await artifactOfToken(ctx, tok, artifactId),
			'document'
		);
		const blocks = await documentBlocks(ctx, artifactId);
		const index = new Map(blocks.map((b, i) => [b.id, i]));
		const byId = new Map(blocks.map((b) => [b.id, b]));
		const notes = await shownNotes(ctx, artifactId);
		const placed = notes
			.filter((n): n is PassageNote => !n.parentId && n.anchor !== undefined)
			.map((n) => ({ note: n, at: relocate(n.anchor, byId.get(n.anchor.blockId)) }))
			.sort(
				(a, b) =>
					(a.at ? (index.get(a.note.anchor.blockId) ?? 1e9) : 1e9) -
						(b.at ? (index.get(b.note.anchor.blockId) ?? 1e9) : 1e9) ||
					(a.at?.start ?? 0) - (b.at?.start ?? 0) ||
					a.note.createdAt - b.note.createdAt
			);
		const writer = await writerNames(ctx, notes);
		const repliesOf = (id: string) =>
			notes
				.filter((n) => n.parentId === id)
				.sort((a, b) => a.createdAt - b.createdAt)
				.map((r) => ({
					id: r._id,
					text: r.text,
					author: writer(r).name,
					createdAt: new Date(r.createdAt).toISOString()
				}));
		return {
			artifactId,
			title: artifact.title,
			rev: head.rev,
			noteCount: placed.length,
			openCount: placed.filter(({ note }) => note.state === 'open').length,
			notes: placed.map(({ note: n, at }) => {
				const block = byId.get(n.anchor.blockId);
				return {
					id: n._id,
					state: n.state,
					blockId: n.anchor.blockId,
					blockType: block?.type ?? null,
					blockText: block?.text ?? null,
					kind: n.anchor.start === n.anchor.end ? 'caret' : 'highlight',
					exact: n.anchor.exact,
					prefix: n.anchor.prefix,
					suffix: n.anchor.suffix,
					detached: at === null,
					text: n.text,
					author: writer(n).name,
					createdAt: new Date(n.createdAt).toISOString(),
					replies: repliesOf(n._id)
				};
			})
		};
	}
});

/**
 * Where a thread is, as an agent reads it: on the whole tile, on one thing of it, or on a passage.
 * A thing's `at` is there when the comment is at a place of it (a point on a board's page or on
 * a slide: comments/place.ts), read out of the `detail`, which stays as it is.
 */
const threadPlace = v.union(
	v.object({ kind: v.literal('whole') }),
	v.object({
		kind: v.literal('record'),
		record: v.string(),
		about: v.string(),
		detail: v.optional(v.string()),
		at: v.optional(v.object({ x: v.number(), y: v.number() }))
	}),
	v.object({ kind: v.literal('passage'), blockId: v.string(), exact: v.string() })
);

/**
 * The threads of notes on a tile of any kind (to an agent: its comments), each with its number
 * `n`, its `status` and its `replies` (oldest first): those not yet marked as done first, then
 * the resolved ones, each group by number. `open`: how many wait for the agent.
 */
export const noteThreads = query({
	args: { token: v.string(), artifactId: v.string() },
	returns: v.object({
		artifactId: v.id('artifacts'),
		kind: artifactKind,
		title: v.string(),
		open: v.number(),
		comments: v.array(
			v.object({
				n: v.number(),
				status: threadStatusValue,
				on: threadPlace,
				text: v.string(),
				author: v.string(),
				at: v.string(),
				replies: v.array(
					v.object({ author: v.string(), agent: v.boolean(), text: v.string(), at: v.string() })
				)
			})
		)
	}),
	handler: async (ctx, { token, artifactId }) => {
		const tok = await requireToken(ctx, token);
		const artifact = await reached(ctx, tok, artifactId);
		const notes = await shownNotes(ctx, artifact._id);
		const numbers = threadNumbers(notes, artifact.noteSeq);
		const writer = await writerNames(ctx, notes);
		const at = (note: Doc<'notes'>) => new Date(note.createdAt).toISOString();
		const comments = notes
			.filter((n) => !n.parentId)
			.map((root) => {
				const replies = notes
					.filter((n) => n.parentId === root._id)
					.sort((a, b) => a.createdAt - b.createdAt);
				const point = pointOf(root.on?.detail);
				return {
					n: numbers.get(root._id)!,
					status: threadStatus(root, replies),
					on: root.anchor
						? { kind: 'passage' as const, blockId: root.anchor.blockId, exact: root.anchor.exact }
						: root.on
							? { kind: 'record' as const, ...root.on, ...(point ? { at: point } : {}) }
							: { kind: 'whole' as const },
					text: root.text,
					author: writer(root).name,
					at: at(root),
					replies: replies.map((r) => {
						const { name, agent } = writer(r);
						return { author: name, agent, text: r.text, at: at(r) };
					})
				};
			})
			.sort(
				(a, b) => Number(a.status === 'resolved') - Number(b.status === 'resolved') || a.n - b.n
			);
		return {
			artifactId: artifact._id,
			kind: artifact.kind,
			title: artifact.title,
			open: comments.filter((c) => c.status === 'open').length,
			comments
		};
	}
});

/**
 * An agent's answer in thread `n` of a tile: a reply written by its token. A thread a person
 * marked as done takes none; only a person opens it again.
 */
export const answerNote = mutation({
	args: { token: v.string(), artifactId: v.string(), n: v.number(), text: v.string() },
	returns: v.object({ artifactId: v.id('artifacts'), n: v.number(), status: threadStatusValue }),
	handler: async (ctx, { token, artifactId, n, text }) => {
		const tok = await requireToken(ctx, token);
		const artifact = await reached(ctx, tok, artifactId);
		const words = cleanNoteText(text);
		const { notes, numbers } = await numberThreads(ctx, artifact);
		const root = notes.find((note) => !note.parentId && numbers.get(note._id) === n);
		if (!root) throw fail('note_not_found', `No comment ${n} on this artifact.`);
		if (root.state === 'resolved') {
			throw fail('note_resolved', 'This comment is marked as done. A person opens it again.');
		}
		await ctx.db.patch('tokens', tok._id, { lastUsedAt: Date.now() });
		await addReply(ctx, root, { kind: 'agent', tokenId: tok._id }, words);
		return { artifactId: artifact._id, n, status: 'answered' as const };
	}
});

/** The token's workspace's recent artifacts. */
export const list = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		const tok = await requireToken(ctx, token);
		const artifacts = await ctx.db
			.query('artifacts')
			.withIndex('by_workspace_and_status_and_updated_at', (q) =>
				q.eq('workspaceId', tok.workspaceId).eq('status', 'active')
			)
			.order('desc')
			.take(50);
		return artifacts.map((a) => ({
			artifactId: a._id,
			kind: a.kind,
			title: a.title,
			noteCount: a.noteCount,
			openNoteCount: a.openNoteCount,
			updatedAt: new Date(a.updatedAt).toISOString()
		}));
	}
});

/**
 * That the token is live and can reach this artifact, and what it is called (null without one):
 * asked before the desktop app's window is brought forward for an agent.
 */
export const find = query({
	args: { token: v.string(), artifactId: v.optional(v.string()) },
	returns: v.object({ title: v.union(v.string(), v.null()) }),
	handler: async (ctx, { token, artifactId }) => {
		const tok = await requireToken(ctx, token);
		if (artifactId === undefined) return { title: null };
		return { title: (await reached(ctx, tok, artifactId)).title };
	}
});

const recordInput = v.object({ id: v.string(), json: v.string() });

/** Create a live artifact in the token's workspace, with the records it starts with. */
export const liveCreate = mutation({
	args: {
		token: v.string(),
		kind: liveKind,
		title: v.string(),
		context: v.optional(v.string()),
		records: v.array(recordInput),
		/** The version of the record format the records were written with. */
		schema: v.number(),
		/** The project of the workspace to file it in. */
		projectId: v.optional(v.string())
	},
	returns: v.object({ artifactId: v.id('artifacts'), rev: v.number() }),
	handler: async (ctx, { token, kind, title, context, records, schema, projectId }) => {
		const tok = await requireToken(ctx, token);
		const now = Date.now();
		await ctx.db.patch('tokens', tok._id, { lastUsedAt: now });
		const artifactId = await ctx.db.insert('artifacts', {
			workspaceId: tok.workspaceId,
			projectId: await projectIn(ctx, tok.workspaceId, projectId),
			title,
			kind,
			context,
			status: 'active',
			// A live artifact is one thing: it stays at version 1. It starts without notes.
			latestVersion: 1,
			noteCount: 0,
			openNoteCount: 0,
			createdBy: { kind: 'agent', tokenId: tok._id },
			createdAt: now,
			updatedAt: now
		});
		await startLive(ctx, artifactId, schema);
		const live = await liveOf(ctx, (await ctx.db.get('artifacts', artifactId))!, kind);
		const rev = await writeRecords(ctx, live, { kind: 'agent', tokenId: tok._id }, records, []);
		return { artifactId, rev };
	}
});

/**
 * What the person who made this token asked their agents to do when an edit is refused because
 * someone changed the same thing after the agent read it (`account.setClash`); null when they
 * asked nothing, and the agent reads again and decides for itself.
 */
export const clashNote = query({
	args: { token: v.string() },
	returns: v.union(v.null(), v.string()),
	handler: async (ctx, { token }) => {
		const tok = await requireToken(ctx, token);
		const clash = (await ctx.db.get('users', tok.createdBy))?.clash;
		return clash?.on && clash.text ? clash.text : null;
	}
});

/** A live artifact's records, each with the `rev` it last changed at, and the artifact's own `rev`. */
export const liveRead = query({
	args: { token: v.string(), artifactId: v.id('artifacts'), kind: liveKind },
	returns: v.object({
		artifactId: v.id('artifacts'),
		title: v.string(),
		context: v.optional(v.string()),
		rev: v.number(),
		records: v.array(v.object({ id: v.string(), json: v.string(), rev: v.number() }))
	}),
	handler: async (ctx, { token, artifactId, kind }) => {
		const tok = await requireToken(ctx, token);
		const { artifact, head } = await liveOf(ctx, await artifactOfToken(ctx, tok, artifactId), kind);
		return {
			artifactId,
			title: artifact.title,
			context: artifact.context,
			rev: head.rev,
			records: await readRecords(ctx, artifactId)
		};
	}
});

/**
 * An agent's change to a live artifact, worked out against the artifact as it was at `baseRev`.
 * If one of the records it writes has changed since (or is gone, or a new one's id is taken),
 * nothing is written and the caller works the edit out again on the newer state
 * (`changed_while_writing`). Changes to other records in the meantime do not stand in the way:
 * an agent and a person can work on one artifact at once, and neither writes over a change it
 * has not seen.
 */
export const liveWrite = mutation({
	args: {
		token: v.string(),
		artifactId: v.id('artifacts'),
		kind: liveKind,
		baseRev: v.number(),
		put: v.array(recordInput),
		remove: v.array(v.string()),
		/** The ids among `put` and `remove` that were there at `baseRev`. */
		existing: v.array(v.string()),
		title: v.optional(v.string())
	},
	returns: v.object({ rev: v.number() }),
	handler: async (ctx, { token, artifactId, kind, baseRev, put, remove, existing, title }) => {
		const tok = await requireToken(ctx, token);
		const live = await liveOf(ctx, await artifactOfToken(ctx, tok, artifactId), kind);
		if (live.head.rev !== baseRev) {
			const was = new Set(existing);
			const ids = new Set([...put.map((r) => r.id), ...remove]);
			const rows = await rowsById(ctx, artifactId, ids);
			for (const id of ids) {
				const row = rows.get(id);
				// Changed or removed since the edit was worked out, or a new record's id was taken.
				const moved = was.has(id) ? !row || row.rev > baseRev : !!row;
				if (moved) {
					throw fail(
						'changed_while_writing',
						'The artifact changed while this edit was worked out.'
					);
				}
			}
		}
		await ctx.db.patch('tokens', tok._id, { lastUsedAt: Date.now() });
		if (title !== undefined) await ctx.db.patch('artifacts', artifactId, { title });
		const rev = await writeRecords(ctx, live, { kind: 'agent', tokenId: tok._id }, put, remove);
		return { rev };
	}
});
