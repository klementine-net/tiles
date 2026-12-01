import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { projectIn, tokenArtifact as artifactOfToken } from './lib/access';
import { requireToken } from './lib/auth';
import { relocate } from '../src/lib/kinds/document/anchors';
import { documentBlocks } from './lib/documents';
import { liveOf, readRecords, rowsById, startLive, writeRecords } from './lib/live';
import { fail } from './lib/errors';
import { liveKind } from './schema';

/**
 * The agent's side, called by the web app's MCP endpoint (src/lib/server/agent.ts) with the
 * agent's token. A token acts for one workspace and sees only that workspace's artifacts
 * (lib/access.ts).
 */

/**
 * The threads on a document, in reading order, with the quoted text inline. Each thread is a
 * root note with its `replies` (oldest first); replies never appear at the top level. A thread
 * whose passage is no longer in the document is `detached`: it keeps the words it quoted.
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
		const notes = (
			await ctx.db
				.query('notes')
				.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
				.take(1000)
		).filter((n) => n.versionId === undefined);
		const placed = notes
			.filter((n) => !n.parentId)
			.map((n) => ({ note: n, at: relocate(n.anchor, byId.get(n.anchor.blockId)) }))
			.sort(
				(a, b) =>
					(a.at ? (index.get(a.note.anchor.blockId) ?? 1e9) : 1e9) -
						(b.at ? (index.get(b.note.anchor.blockId) ?? 1e9) : 1e9) ||
					(a.at?.start ?? 0) - (b.at?.start ?? 0) ||
					a.note.createdAt - b.note.createdAt
			);
		const authors = new Map<string, string>();
		for (const n of notes) {
			if (authors.has(n.authorId)) continue;
			authors.set(n.authorId, (await ctx.db.get('users', n.authorId))?.name ?? 'Someone');
		}
		const repliesOf = (id: string) =>
			notes
				.filter((n) => n.parentId === id)
				.sort((a, b) => a.createdAt - b.createdAt)
				.map((r) => ({
					id: r._id,
					text: r.text,
					author: authors.get(r.authorId) ?? 'Someone',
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
					author: authors.get(n.authorId) ?? 'Someone',
					createdAt: new Date(n.createdAt).toISOString(),
					replies: repliesOf(n._id)
				};
			})
		};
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
			// A live artifact is one thing: it stays at version 1 and has no notes.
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
