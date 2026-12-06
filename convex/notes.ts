import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { memberArtifact } from './lib/access';
import { documentBlock } from './lib/documents';
import { fail } from './lib/errors';
import { huesIn } from './lib/hues';
import type { Actor } from './lib/live';
import { anchor, noteOn, noteState } from './schema';
import { ownHue } from '../src/lib/live/presence';

/**
 * Notes on a tile of any kind (on the screen: comments). A root note opens a thread, on a
 * passage of a document's block (or a caret between words), on one thing of the tile, or on the
 * tile as a whole; replies hang under it. Members of the tile's workspace read and write; you
 * edit and delete your own words; anyone in the workspace resolves a thread. An agent reads the
 * threads and answers them through its token (agent.ts); only a person marks one as done.
 * Counters on the artifact count threads (roots), not replies, and every thread has a number in
 * its tile that is never given twice. The tile changes under its notes: a passage note keeps its
 * block's id and its words, and the screen finds the passage again (anchors.ts); a note on a
 * thing keeps what the thing was called.
 */

const MAX_TEXT = 16_000;
/** The id of the thing a note is on, what it was called and the kind's detail: each this long. */
const MAX_ON = 200;
/** How many notes of one tile are read at once: its threads with their replies. */
const MAX_NOTES = 1000;

const author = v.object({
	name: v.string(),
	picture: v.optional(v.string()),
	hue: v.number(),
	/** An agent wrote it: `name` is its token's, without a picture, in hue 0. */
	agent: v.boolean()
});

/** Where a thread stands (`threadStatus`). */
export const threadStatusValue = v.union(
	v.literal('open'),
	v.literal('answered'),
	v.literal('resolved')
);

/** A note of this artifact the caller can see, else note_not_found. */
async function memberNote(ctx: MutationCtx, noteId: Id<'notes'>) {
	const note = await ctx.db.get('notes', noteId);
	if (!note) throw fail('note_not_found', 'No such note.');
	const { artifact, user } = await memberArtifact(ctx, note.artifactId).catch(() => {
		throw fail('note_not_found', 'No such note.');
	});
	return { note, artifact, user };
}

/** A note's words as they are kept: trimmed, 1 to 16,000 characters. */
export function cleanNoteText(text: string) {
	const t = text.trim();
	if (!t) throw fail('note_empty', 'A note needs some words.');
	if (t.length > MAX_TEXT) throw fail('note_too_long', 'Notes are limited to 16k characters.');
	return t;
}

/**
 * The thing a note is on, as it is kept: trimmed, an empty `detail` left out. That the record
 * exists is not checked: a sheet's empty cell has none, and the screen says when a thing is gone.
 */
function cleanOn(on: { record: string; about: string; detail?: string }) {
	const record = on.record.trim();
	const about = on.about.trim();
	const detail = on.detail?.trim();
	if (!record || record.length > MAX_ON) {
		throw fail('argument_invalid', `\`on.record\` is a record's id of 1 to ${MAX_ON} characters.`);
	}
	if (about.length > MAX_ON) {
		throw fail('argument_invalid', `\`on.about\` has at most ${MAX_ON} characters.`);
	}
	if (detail && detail.length > MAX_ON) {
		throw fail('argument_invalid', `\`on.detail\` has at most ${MAX_ON} characters.`);
	}
	return { record, about, ...(detail ? { detail } : {}) };
}

/** Who wrote a note: a person, or an agent through its token. None: a row that names neither. */
export function writerOf(note: Pick<Doc<'notes'>, 'authorId' | 'tokenId'>): Actor | undefined {
	if (note.tokenId) return { kind: 'agent', tokenId: note.tokenId };
	if (note.authorId) return { kind: 'person', userId: note.authorId };
	return undefined;
}

/**
 * Where a thread stands: `resolved` once a person marked it as done; else `answered` while the
 * last word in it (its newest reply, or the root when it has none) is an agent's; else `open`,
 * which is what waits for the agent. `replies` in the order they were written.
 */
export function threadStatus(
	root: Pick<Doc<'notes'>, 'state' | 'tokenId' | 'createdAt'>,
	replies: Pick<Doc<'notes'>, 'tokenId' | 'createdAt'>[]
): 'open' | 'answered' | 'resolved' {
	if (root.state === 'resolved') return 'resolved';
	let last: Pick<Doc<'notes'>, 'tokenId' | 'createdAt'> = root;
	// Of two written in the same millisecond, the one written later has the last word.
	for (const reply of replies) if (reply.createdAt >= last.createdAt) last = reply;
	return last.tokenId ? 'answered' : 'open';
}

/**
 * A tile's notes as they are shown, in the order they were written: all but those left on a
 * document's old version.
 */
export async function shownNotes(
	ctx: QueryCtx,
	artifactId: Id<'artifacts'>
): Promise<Doc<'notes'>[]> {
	const notes = await ctx.db
		.query('notes')
		.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
		.take(MAX_NOTES);
	return notes.filter((n) => n.versionId === undefined);
}

/**
 * Every thread's number in its tile, by its root's id. A root written before threads had
 * numbers has none kept yet: those take the numbers after the last one given (`noteSeq`),
 * oldest first. `numberThreads` keeps exactly these, so a number a read has shown stays.
 */
export function threadNumbers(
	notes: Doc<'notes'>[],
	noteSeq: number | undefined
): Map<Id<'notes'>, number> {
	const roots = notes.filter((n) => !n.parentId);
	const numbers = new Map<Id<'notes'>, number>();
	let last = noteSeq ?? 0;
	for (const root of roots) {
		if (root.n === undefined) continue;
		numbers.set(root._id, root.n);
		last = Math.max(last, root.n);
	}
	// The sort is stable: of two written in the same millisecond, the one written first is first.
	const unnumbered = roots
		.filter((n) => n.n === undefined)
		.sort((a, b) => a.createdAt - b.createdAt);
	for (const root of unnumbered) numbers.set(root._id, ++last);
	return numbers;
}

/**
 * Before any write that adds to a tile's notes or takes a thread away: every thread without a
 * number gets the one `threadNumbers` shows for it, and the artifact keeps the last number
 * given. Safe to run again: a numbered thread keeps its number. Answers the tile's notes as
 * they were read, their numbers, and the last number given.
 */
export async function numberThreads(ctx: MutationCtx, artifact: Doc<'artifacts'>) {
	const notes = await shownNotes(ctx, artifact._id);
	const numbers = threadNumbers(notes, artifact.noteSeq);
	let last = artifact.noteSeq ?? 0;
	for (const note of notes) {
		const n = numbers.get(note._id);
		if (n === undefined) continue;
		last = Math.max(last, n);
		if (note.n === undefined) await ctx.db.patch('notes', note._id, { n });
	}
	if (last !== (artifact.noteSeq ?? 0)) {
		await ctx.db.patch('artifacts', artifact._id, { noteSeq: last });
	}
	return { notes, numbers, last };
}

/**
 * A reply under a thread's root, by a person or by an agent: it takes the root's place in the
 * tile, and the tile counts as changed.
 */
export async function addReply(
	ctx: MutationCtx,
	root: Doc<'notes'>,
	by: Actor,
	text: string
): Promise<Id<'notes'>> {
	const now = Date.now();
	const id = await ctx.db.insert('notes', {
		artifactId: root.artifactId,
		parentId: root._id,
		anchor: root.anchor,
		on: root.on,
		text,
		...(by.kind === 'agent' ? { tokenId: by.tokenId } : { authorId: by.userId }),
		state: 'open',
		createdAt: now,
		updatedAt: now
	});
	await ctx.db.patch('artifacts', root.artifactId, { updatedAt: now });
	return id;
}

/**
 * The notes on a tile, roots and replies as one flat list (`parentId` ties a reply to its
 * root), oldest first; the screen puts the threads in order, since only it knows where each one
 * is now. A root has its thread's number `n` and its `status`; `anchor` (a document's passage)
 * or `on` (a thing of the tile) says where it is, neither: on the tile as a whole. `mine`: the
 * caller wrote it.
 */
export const list = query({
	args: { artifactId: v.string() },
	returns: v.array(
		v.object({
			id: v.id('notes'),
			parentId: v.optional(v.id('notes')),
			n: v.optional(v.number()),
			status: v.optional(threadStatusValue),
			anchor: v.optional(anchor),
			on: v.optional(noteOn),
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
		const notes = await shownNotes(ctx, artifact._id);
		const numbers = threadNumbers(notes, artifact.noteSeq);
		const replies = new Map<Id<'notes'>, Doc<'notes'>[]>();
		for (const n of notes) {
			if (n.parentId) replies.set(n.parentId, [...(replies.get(n.parentId) ?? []), n]);
		}
		// Each person in the hue they have in this artifact, as their face and caret there.
		const hues = await huesIn(ctx, artifact._id);
		const authors = new Map<
			string,
			{ name: string; picture?: string; hue: number; agent: boolean }
		>();
		for (const n of notes) {
			const by = writerOf(n);
			if (!by) continue;
			if (by.kind === 'agent') {
				if (authors.has(by.tokenId)) continue;
				const token = await ctx.db.get('tokens', by.tokenId);
				authors.set(by.tokenId, { name: token?.name ?? 'An agent', hue: 0, agent: true });
			} else {
				if (authors.has(by.userId)) continue;
				const u = await ctx.db.get('users', by.userId);
				authors.set(by.userId, {
					name: u?.name ?? 'Someone',
					picture: u?.picture,
					hue: hues.get(by.userId)?.hue ?? ownHue(by.userId),
					agent: false
				});
			}
		}
		return notes
			.sort((a, b) => a.createdAt - b.createdAt)
			.map((n) => ({
				id: n._id,
				parentId: n.parentId,
				...(n.parentId
					? {}
					: { n: numbers.get(n._id), status: threadStatus(n, replies.get(n._id) ?? []) }),
				anchor: n.anchor,
				on: n.on,
				text: n.text,
				state: n.state,
				author: authors.get(n.tokenId ?? n.authorId ?? '') ?? {
					name: 'Someone',
					hue: 0,
					agent: false
				},
				mine: n.authorId === user._id,
				createdAt: n.createdAt,
				updatedAt: n.updatedAt
			}));
	}
});

/**
 * A member's note. A new thread: on a passage of one of a document's blocks as it is now
 * (`anchor`, start < end, or a caret, start === end), on one thing of a tile of any kind (`on`),
 * or with neither on the tile as a whole; it gets the tile's next number. With `parentId`: a
 * reply in that thread, which takes the root's place whatever else is passed.
 */
export const add = mutation({
	args: {
		artifactId: v.id('artifacts'),
		anchor: v.optional(anchor),
		on: v.optional(noteOn),
		parentId: v.optional(v.id('notes')),
		text: v.string()
	},
	returns: v.id('notes'),
	handler: async (ctx, args) => {
		const { artifact, user } = await memberArtifact(ctx, args.artifactId);
		const text = cleanNoteText(args.text);

		if (args.parentId) {
			const parent = await ctx.db.get('notes', args.parentId);
			if (!parent || parent.artifactId !== artifact._id) {
				throw fail('note_not_found', 'No such note.');
			}
			// Replies hang under the thread's root, never under another reply.
			const rootId = parent.parentId ?? parent._id;
			const root = rootId === parent._id ? parent : await ctx.db.get('notes', rootId);
			if (!root) throw fail('note_not_found', 'No such note.');
			await numberThreads(ctx, artifact);
			return await addReply(ctx, root, { kind: 'person', userId: user._id }, text);
		}

		if (args.anchor && args.on) {
			throw fail('argument_invalid', 'A thread is on a passage (`anchor`) or on a thing (`on`).');
		}
		let place: Pick<Doc<'notes'>, 'anchor' | 'on'> = {};
		if (args.anchor) {
			if (artifact.kind !== 'document') {
				throw fail('kind_mismatch', `A ${artifact.kind} has no passages; only a document does.`);
			}
			const block = await documentBlock(ctx, artifact._id, args.anchor.blockId);
			if (!block) throw fail('anchor_block_missing', 'The anchored block does not exist.');
			const { start, end } = args.anchor;
			if (start < 0 || end < start || end > block.text.length) {
				throw fail('anchor_out_of_range', 'The anchor is outside the block.');
			}
			place = { anchor: { ...args.anchor, exact: block.text.slice(start, end) } };
		} else if (args.on) {
			place = { on: cleanOn(args.on) };
		}
		const n = (await numberThreads(ctx, artifact)).last + 1;
		const now = Date.now();
		const id = await ctx.db.insert('notes', {
			artifactId: artifact._id,
			...place,
			n,
			text,
			authorId: user._id,
			state: 'open',
			createdAt: now,
			updatedAt: now
		});
		await ctx.db.patch('artifacts', artifact._id, {
			noteCount: artifact.noteCount + 1,
			openNoteCount: artifact.openNoteCount + 1,
			noteSeq: n,
			updatedAt: now
		});
		return id;
	}
});

/** Your own note's new words. An agent's note is nobody's. */
export const update = mutation({
	args: { noteId: v.id('notes'), text: v.string() },
	returns: v.null(),
	handler: async (ctx, { noteId, text }) => {
		const { note, user } = await memberNote(ctx, noteId);
		if (note.authorId !== user._id) throw fail('note_not_yours', 'Only its author edits a note.');
		await ctx.db.patch('notes', noteId, { text: cleanNoteText(text), updatedAt: Date.now() });
		return null;
	}
});

/**
 * Your own note, gone; a thread's root takes its replies with it, an agent's among them. The
 * thread's number is not given again.
 */
export const remove = mutation({
	args: { noteId: v.id('notes') },
	returns: v.null(),
	handler: async (ctx, { noteId }) => {
		const { note, artifact, user } = await memberNote(ctx, noteId);
		if (note.authorId !== user._id) throw fail('note_not_yours', 'Only its author deletes a note.');
		if (!note.parentId) {
			// The threads that stay keep the numbers they were shown with.
			await numberThreads(ctx, artifact);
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

/** A thread resolved or reopened, by anyone in the workspace: a person, never an agent. */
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
