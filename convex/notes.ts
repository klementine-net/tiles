import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { memberArtifact as memberOf } from './lib/access';
import { documentBlock } from './lib/documents';
import { fail } from './lib/errors';
import { huesIn } from './lib/hues';
import { anchor, noteState } from './schema';
import { ownHue } from '../src/lib/live/presence';

/**
 * Notes on a document: a root note marks a passage of one block (or a caret between words) and
 * opens a thread; replies hang under it. Members of the artifact's workspace read and write; you
 * edit and delete your own words; anyone in the workspace resolves a thread. Counters on the
 * artifact count threads (roots), not replies. The document changes under its notes: a note
 * keeps its block's id and its words, and the screen finds the passage again (anchors.ts).
 */

const MAX_TEXT = 16_000;
const author = v.object({ name: v.string(), picture: v.optional(v.string()), hue: v.number() });

/** The document, for a member; a stranger sees "no such artifact". */
async function memberArtifact(ctx: QueryCtx | MutationCtx, id: string) {
	const { artifact, user } = await memberOf(ctx, id);
	// Notes mark passages of a document's text; the other kinds have none yet.
	if (artifact.kind !== 'document') throw fail('kind_mismatch', 'Notes go on documents.');
	return { artifact, user };
}

/** A note of this artifact the caller can see, else note_not_found. */
async function memberNote(ctx: MutationCtx, noteId: Id<'notes'>) {
	const note = await ctx.db.get('notes', noteId);
	if (!note) throw fail('note_not_found', 'No such note.');
	const { artifact, user } = await memberArtifact(ctx, note.artifactId).catch(() => {
		throw fail('note_not_found', 'No such note.');
	});
	return { note, artifact, user };
}

function cleanText(text: string) {
	const t = text.trim();
	if (!t) throw fail('note_empty', 'A note needs some words.');
	if (t.length > MAX_TEXT) throw fail('note_too_long', 'Notes are limited to 16k characters.');
	return t;
}

/**
 * The notes on a document, roots and replies as one flat list (`parentId` ties a reply to its
 * root), oldest first; the screen puts the threads in reading order, since only it knows where
 * each passage is now. `mine`: the caller wrote it.
 */
export const list = query({
	args: { artifactId: v.string() },
	returns: v.array(
		v.object({
			id: v.id('notes'),
			parentId: v.optional(v.id('notes')),
			anchor,
			text: v.string(),
			state: noteState,
			author,
			mine: v.boolean(),
			createdAt: v.number(),
			updatedAt: v.number()
		})
	),
	handler: async (ctx, args) => {
		const { artifact, user } = await memberArtifact(ctx, args.artifactId);
		const notes = (
			await ctx.db
				.query('notes')
				.withIndex('by_artifact', (q) => q.eq('artifactId', artifact._id))
				.take(1000)
		).filter((n) => n.versionId === undefined);
		// Each author in the hue they have in this artifact, as their face and caret there.
		const hues = await huesIn(ctx, artifact._id);
		const authors = new Map<string, { name: string; picture?: string; hue: number }>();
		for (const n of notes) {
			if (authors.has(n.authorId)) continue;
			const u = await ctx.db.get('users', n.authorId);
			authors.set(n.authorId, {
				name: u?.name ?? 'Someone',
				picture: u?.picture,
				hue: hues.get(n.authorId)?.hue ?? ownHue(n.authorId)
			});
		}
		return notes
			.sort((a, b) => a.createdAt - b.createdAt)
			.map((n) => ({
				id: n._id,
				parentId: n.parentId,
				anchor: n.anchor,
				text: n.text,
				state: n.state,
				author: authors.get(n.authorId) ?? { name: 'Someone', hue: ownHue(n.authorId) },
				mine: n.authorId === user._id,
				createdAt: n.createdAt,
				updatedAt: n.updatedAt
			}));
	}
});

/**
 * A member's note: a new thread on a passage of one block as it is now (start < end) or a caret
 * (start === end), or, with `parentId`, a reply in that thread (it takes the root's anchor).
 */
export const add = mutation({
	args: {
		artifactId: v.id('artifacts'),
		anchor: v.optional(anchor),
		parentId: v.optional(v.id('notes')),
		text: v.string()
	},
	returns: v.id('notes'),
	handler: async (ctx, args) => {
		const { artifact, user } = await memberArtifact(ctx, args.artifactId);
		const text = cleanText(args.text);
		const now = Date.now();

		if (args.parentId) {
			const parent = await ctx.db.get('notes', args.parentId);
			if (!parent || parent.artifactId !== artifact._id) {
				throw fail('note_not_found', 'No such note.');
			}
			// Replies hang under the thread's root, never under another reply.
			const rootId = parent.parentId ?? parent._id;
			const root = rootId === parent._id ? parent : await ctx.db.get('notes', rootId);
			if (!root) throw fail('note_not_found', 'No such note.');
			const id = await ctx.db.insert('notes', {
				artifactId: artifact._id,
				parentId: root._id,
				anchor: root.anchor,
				text,
				authorId: user._id,
				state: 'open',
				createdAt: now,
				updatedAt: now
			});
			await ctx.db.patch('artifacts', artifact._id, { updatedAt: now });
			return id;
		}

		if (!args.anchor) throw fail('argument_invalid', 'A new thread needs an anchor.');
		const block = await documentBlock(ctx, artifact._id, args.anchor.blockId);
		if (!block) throw fail('anchor_block_missing', 'The anchored block does not exist.');
		const { start, end } = args.anchor;
		if (start < 0 || end < start || end > block.text.length) {
			throw fail('anchor_out_of_range', 'The anchor is outside the block.');
		}
		const id = await ctx.db.insert('notes', {
			artifactId: artifact._id,
			anchor: { ...args.anchor, exact: block.text.slice(start, end) },
			text,
			authorId: user._id,
			state: 'open',
			createdAt: now,
			updatedAt: now
		});
		await ctx.db.patch('artifacts', artifact._id, {
			noteCount: artifact.noteCount + 1,
			openNoteCount: artifact.openNoteCount + 1,
			updatedAt: now
		});
		return id;
	}
});

/** Your own note's new words. */
export const update = mutation({
	args: { noteId: v.id('notes'), text: v.string() },
	returns: v.null(),
	handler: async (ctx, { noteId, text }) => {
		const { note, user } = await memberNote(ctx, noteId);
		if (note.authorId !== user._id) throw fail('note_not_yours', 'Only its author edits a note.');
		await ctx.db.patch('notes', noteId, { text: cleanText(text), updatedAt: Date.now() });
		return null;
	}
});

/** Your own note, gone; a thread's root takes its replies with it. */
export const remove = mutation({
	args: { noteId: v.id('notes') },
	returns: v.null(),
	handler: async (ctx, { noteId }) => {
		const { note, artifact, user } = await memberNote(ctx, noteId);
		if (note.authorId !== user._id) throw fail('note_not_yours', 'Only its author deletes a note.');
		if (!note.parentId) {
			const replies = await ctx.db
				.query('notes')
				.withIndex('by_parent', (q) => q.eq('parentId', noteId))
				.take(500);
			for (const r of replies) await ctx.db.delete('notes', r._id);
			await ctx.db.patch('artifacts', artifact._id, {
				noteCount: Math.max(0, artifact.noteCount - 1),
				openNoteCount: Math.max(0, artifact.openNoteCount - (note.state === 'open' ? 1 : 0)),
				updatedAt: Date.now()
			});
		}
		await ctx.db.delete('notes', noteId);
		return null;
	}
});

/** A thread resolved or reopened, by anyone in the workspace. */
export const setState = mutation({
	args: { noteId: v.id('notes'), state: noteState },
	returns: v.null(),
	handler: async (ctx, { noteId, state }) => {
		const { note, artifact } = await memberNote(ctx, noteId);
		const rootId = note.parentId ?? note._id;
		const root = rootId === note._id ? note : await ctx.db.get('notes', rootId);
		if (!root) throw fail('note_not_found', 'No such note.');
		if (root.state === state) return null;
		const now = Date.now();
		await ctx.db.patch('notes', root._id, {
			state,
			resolvedAt: state === 'resolved' ? now : undefined,
			resolvedBy: state === 'resolved' ? 'human' : undefined,
			updatedAt: now
		});
		await ctx.db.patch('artifacts', artifact._id, {
			openNoteCount: Math.max(0, artifact.openNoteCount + (state === 'open' ? 1 : -1)),
			updatedAt: now
		});
		return null;
	}
});
