import { v, type Infer } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import {
	action,
	internalAction,
	internalMutation,
	internalQuery,
	query,
	type ActionCtx
} from './_generated/server';
import { LIMITS } from '../src/lib/errors';
import { dataUrl } from '../src/lib/pictures/bytes';
import { refsIn } from '../src/lib/pictures/ref';
import { KIND_SHARED } from '../src/lib/kinds/shared';
import { TABLE_READERS } from '../src/lib/kinds/table-readers';
import { isLinked, type Table, type TableRead } from '../src/lib/kinds/tables';
import { ArtifactError } from '../src/lib/live/error';
import { isQuery } from '../src/lib/queries/sql';
import { endCopy, sendCopy, type MadeLink } from '../src/lib/share/service';
import { sharedByMember } from './lib/access';
import { convexError, fail } from './lib/errors';
import { liveOf, readRecords } from './lib/live';
import { shareAddress, shareOf } from './lib/share';
import { artifactKind } from './schema';

/**
 * Sharing a tile by link (docs/sharing.md): a copy of it goes to the sharing service, where
 * whoever has the link can look at it without an account. It leaves only when a person says so,
 * and stays as it was until they say so again. A tile has one link at most. The link's key,
 * which changes and deletes the copy, is kept here and no function a browser calls returns it.
 *
 * What a copy holds is decided by the tile's kind (src/lib/kinds/shared.ts); who may share, in
 * lib/access.ts (`sharedByMember`).
 */

/** The service could not be reached to end a link: it is asked again after this long. */
const AGAIN_MS = 10 * 60_000;

/**
 * The tile's link, for its Share dialog. `on`: a link can be made here (an address to share to is
 * set, and the kind can be shared). A link made earlier is there either way, so it can be ended.
 */
export const state = query({
	args: { artifactId: v.string() },
	returns: v.object({
		/** The host a copy would go to; null: this tile cannot be shared, or not from here. */
		to: v.union(v.null(), v.string()),
		link: v.union(
			v.null(),
			v.object({
				url: v.string(),
				madeAt: v.number(),
				expiresAt: v.number(),
				/** The tile says something else by now than the copy does. */
				changed: v.boolean()
			})
		)
	}),
	handler: async (ctx, { artifactId }) => {
		const { artifact } = await sharedByMember(ctx, artifactId);
		const share = await shareOf(ctx, artifact._id);
		const { head } = await liveOf(ctx, artifact);
		const address = KIND_SHARED[artifact.kind] && shareAddress();
		return {
			to: address ? new URL(address).host : null,
			link: share && {
				url: share.url,
				madeAt: share.madeAt,
				expiresAt: share.expiresAt,
				changed: share.rev !== head.rev || share.title !== artifact.title
			}
		};
	}
});

const stored = v.array(v.object({ id: v.string(), json: v.string() }));
const known = v.object({
	url: v.string(),
	token: v.string(),
	key: v.string(),
	expiresAt: v.number()
});

/** The tile as it is now, for the copy; and the link it has, if it has one. */
const shown = v.object({
	id: v.id('artifacts'),
	kind: artifactKind,
	title: v.string(),
	rev: v.number(),
	records: stored,
	/** The latest answers to its cards' queries. */
	answers: v.array(
		v.object({
			card: v.string(),
			connection: v.string(),
			sql: v.string(),
			rows: v.string(),
			cut: v.number()
		})
	),
	link: v.union(v.null(), known)
});
type Tile = Infer<typeof shown>;

export const tile = internalQuery({
	args: { artifactId: v.string() },
	returns: shown,
	handler: async (ctx, { artifactId }) => {
		const { artifact } = await sharedByMember(ctx, artifactId);
		const { head } = await liveOf(ctx, artifact);
		const answers = await ctx.db
			.query('queryResults')
			.withIndex('by_artifact_and_card', (q) => q.eq('artifactId', artifact._id))
			.take(LIMITS.liveRecords);
		const share = await shareOf(ctx, artifact._id);
		return {
			id: artifact._id,
			kind: artifact.kind,
			title: artifact.title,
			rev: head.rev,
			records: (await readRecords(ctx, artifact._id)).map(({ id, json }) => ({ id, json })),
			answers: answers.flatMap((a) =>
				a.rows === undefined
					? []
					: [
							{
								card: a.cardId,
								connection: a.connectionId,
								sql: a.sql,
								rows: a.rows,
								cut: a.cut ?? 0
							}
						]
			),
			link: share && {
				url: share.url,
				token: share.token,
				key: share.key,
				expiresAt: share.expiresAt
			}
		};
	}
});

/** A tile another one reads a table from, for the same person; null where they cannot reach it. */
export const source = internalQuery({
	args: { artifactId: v.string() },
	returns: v.union(v.null(), v.object({ kind: artifactKind, records: stored })),
	handler: async (ctx, { artifactId }) => {
		const reached = await sharedByMember(ctx, artifactId).catch(() => null);
		if (!reached) return null;
		const { artifact } = reached;
		return {
			kind: artifact.kind,
			records: (await readRecords(ctx, artifact._id)).map(({ id, json }) => ({ id, json }))
		};
	}
});

/** What the tile's cards or slides show right now; what cannot be read is left out. */
async function tablesOf(ctx: ActionCtx, tile: Tile): Promise<Map<string, TableRead>> {
	const tables = new Map<string, TableRead>();
	const sheets = new Map<string, { kind: Tile['kind']; records: Tile['records'] } | null>();
	for (const [id, from] of KIND_SHARED[tile.kind]?.sources?.(tile.records) ?? []) {
		if (isQuery(from)) {
			const answer = tile.answers.find(
				(a) => a.card === id && a.connection === from.connection && a.sql === from.sql
			);
			if (answer) tables.set(id, { rows: JSON.parse(answer.rows) as Table, cut: answer.cut });
		} else if (isLinked(from)) {
			if (!sheets.has(from.sheet)) {
				sheets.set(
					from.sheet,
					await ctx.runQuery(internal.sharing.source, { artifactId: from.sheet })
				);
			}
			const sheet = sheets.get(from.sheet);
			const read = sheet && TABLE_READERS[sheet.kind];
			if (!read) continue;
			try {
				tables.set(id, read(sheet.records, from.range, from.aggregate));
			} catch (e) {
				// A range that is not there (any more): the card said so too.
				if (!(e instanceof ArtifactError)) throw e;
			}
		}
	}
	return tables;
}

/** The files of the pictures the tile names, by name: its own, each once. */
async function picturesOf(ctx: ActionCtx, tile: Tile): Promise<Map<string, string>> {
	const names = new Set(tile.records.flatMap(({ json }) => refsIn(json).map(({ name }) => name)));
	if (names.size === 0) return new Map();
	const kept = await ctx.runQuery(internal.pictures.ofTile, {
		artifactId: tile.id,
		names: [...names]
	});
	// As text a file is a third longer. Told before any of them is read.
	if (kept.reduce((sum, { size }) => sum + (size * 4) / 3, 0) > LIMITS.importBytes) {
		throw fail('share_too_large', `A copy can have ${LIMITS.importBytes} bytes at most.`);
	}
	const files = new Map<string, string>();
	for (const { name, storageId, type } of kept) {
		const file = await ctx.storage.get(storageId);
		if (file) files.set(name, dataUrl(type, new Uint8Array(await file.arrayBuffer())));
	}
	return files;
}

/**
 * Makes the tile's link, or puts the tile as it is now behind the link it has (its days count
 * anew). Refusals: `share_off`, `share_not_possible`, `share_too_large`, and what the service
 * says (src/lib/share/service.ts). `share_gone`: the link it had is dead and forgotten now, so
 * the next one is a new one.
 */
export const make = action({
	args: { artifactId: v.string() },
	returns: v.object({ url: v.string() }),
	handler: async (ctx, { artifactId }): Promise<{ url: string }> => {
		const tile: Tile = await ctx.runQuery(internal.sharing.tile, { artifactId });
		const shared = KIND_SHARED[tile.kind];
		if (!shared) throw fail('share_not_possible', `A ${tile.kind} is not shared by link.`);
		// One whose days are over is no link any more, remembered or not.
		const link = tile.link && tile.link.expiresAt > Date.now() ? tile.link : undefined;
		// With sharing off nothing leaves, not even an update of a link made before; `stop`
		// still ends one.
		if (!shareAddress()) throw fail('share_off', 'No address to share to is set (SHARE_URL).');
		const address = link ? new URL(link.url).origin : shareAddress()!;
		const file = shared.write({
			title: tile.title,
			records: tile.records,
			tables: await tablesOf(ctx, tile),
			pictures: await picturesOf(ctx, tile)
		});
		if (new TextEncoder().encode(file).length > LIMITS.importBytes) {
			throw fail('share_too_large', `A copy can have ${LIMITS.importBytes} bytes at most.`);
		}
		let made: MadeLink;
		try {
			made = await sendCopy(address, { kind: tile.kind, title: tile.title, file }, link);
		} catch (e) {
			if (e instanceof ArtifactError && e.code === 'share_gone' && link) {
				await ctx.runMutation(internal.sharing.forget, { token: link.token });
			}
			throw convexError(e);
		}
		await ctx.runMutation(internal.sharing.keep, {
			artifactId: tile.id,
			title: tile.title,
			rev: tile.rev,
			...made
		});
		return { url: made.url };
	}
});

/** Ends the tile's link: the copy is deleted, for everyone. Where there is none, nothing happens. */
export const stop = action({
	args: { artifactId: v.string() },
	returns: v.null(),
	handler: async (ctx, { artifactId }): Promise<null> => {
		const link = await ctx.runQuery(internal.sharing.link, { artifactId });
		if (!link) return null;
		try {
			await endCopy(new URL(link.url).origin, link);
		} catch (e) {
			throw convexError(e);
		}
		await ctx.runMutation(internal.sharing.forget, { token: link.token });
		return null;
	}
});

export const link = internalQuery({
	args: { artifactId: v.string() },
	returns: v.union(v.null(), known),
	handler: async (ctx, { artifactId }) => {
		const { artifact } = await sharedByMember(ctx, artifactId);
		const share = await shareOf(ctx, artifact._id);
		return (
			share && {
				url: share.url,
				token: share.token,
				key: share.key,
				expiresAt: share.expiresAt
			}
		);
	}
});

/** Remembers the link a tile has now, until it runs out. */
export const keep = internalMutation({
	args: {
		artifactId: v.id('artifacts'),
		title: v.string(),
		rev: v.number(),
		url: v.string(),
		token: v.string(),
		key: v.string(),
		madeAt: v.number(),
		expiresAt: v.number()
	},
	returns: v.null(),
	handler: async (ctx, args) => {
		const artifact = await ctx.db.get('artifacts', args.artifactId);
		if (!artifact || artifact.status === 'trash') {
			// Thrown away while its copy was on the way: nobody would find this link to end it.
			await ctx.scheduler.runAfter(0, internal.sharing.end, {
				url: args.url,
				token: args.token,
				key: args.key,
				until: args.expiresAt
			});
			return null;
		}
		const before = await shareOf(ctx, args.artifactId);
		if (before && before.token !== args.token) {
			// Two people made one at the same moment: the one nobody will find again ends.
			await ctx.scheduler.runAfter(0, internal.sharing.end, {
				url: before.url,
				token: before.token,
				key: before.key,
				until: before.expiresAt
			});
		}
		if (before) await ctx.db.replace('shares', before._id, args);
		else await ctx.db.insert('shares', args);
		await ctx.scheduler.runAt(args.expiresAt, internal.sharing.ranOut, { token: args.token });
		return null;
	}
});

export const forget = internalMutation({
	args: { token: v.string() },
	returns: v.null(),
	handler: async (ctx, { token }) => {
		const share = await ctx.db
			.query('shares')
			.withIndex('by_token', (q) => q.eq('token', token))
			.first();
		if (share) await ctx.db.delete('shares', share._id);
		return null;
	}
});

/** A link's days are over (unless it was updated meanwhile): the service has deleted the copy. */
export const ranOut = internalMutation({
	args: { token: v.string() },
	returns: v.null(),
	handler: async (ctx, { token }) => {
		const share = await ctx.db
			.query('shares')
			.withIndex('by_token', (q) => q.eq('token', token))
			.first();
		if (share && share.expiresAt <= Date.now()) await ctx.db.delete('shares', share._id);
		return null;
	}
});

/** A tile went to the trash (artifacts.trash): if it is still gone after a moment, its link ends. */
export const left = internalMutation({
	args: { artifactId: v.id('artifacts') },
	returns: v.null(),
	handler: async (ctx, { artifactId }) => {
		const artifact = await ctx.db.get('artifacts', artifactId);
		if (artifact && artifact.status !== 'trash') return null;
		const share = await shareOf(ctx, artifactId);
		if (!share) return null;
		await ctx.scheduler.runAfter(0, internal.sharing.end, endOf(share));
		await ctx.db.delete('shares', share._id);
		return null;
	}
});

const endOf = (share: Doc<'shares'>) => ({
	url: share.url,
	token: share.token,
	key: share.key,
	until: share.expiresAt
});

/** Ends a link that belongs to no tile any more; asks again until the service has answered. */
export const end = internalAction({
	args: { url: v.string(), token: v.string(), key: v.string(), until: v.number() },
	returns: v.null(),
	handler: async (ctx, args) => {
		try {
			await endCopy(new URL(args.url).origin, args);
		} catch (e) {
			if (!(e instanceof ArtifactError)) throw e;
			// The copy goes by itself then.
			if (Date.now() + AGAIN_MS < args.until) {
				await ctx.scheduler.runAfter(AGAIN_MS, internal.sharing.end, args);
			}
		}
		return null;
	}
});
