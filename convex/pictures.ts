import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import {
	action,
	internalMutation,
	internalQuery,
	mutation,
	query,
	type ActionCtx
} from './_generated/server';
import { readPicture } from '../src/lib/pictures/bytes';
import { pictureRef } from '../src/lib/pictures/ref';
import { requireMember, requireToken } from './lib/auth';
import { convexError, fail } from './lib/errors';
import { sha256hex } from './lib/hash';
import { pictureIn, useOf } from './lib/pictures';
import { actor } from './schema';

/**
 * Pictures in tiles (docs/pictures.md). A file comes in whole, is told by its bytes
 * (src/lib/pictures/bytes.ts) and kept once in the file storage; what a tile carries is a
 * reference. It is there for its workspace's members and agents, and goes a day after no tile
 * names it any more.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long an address to send a picture to is good for. */
const DOOR_MS = 10 * 60 * 1000;
const SWEEP_STEP = 100;

const data = v.bytes();

/** Keeps a file for whoever `mine` is, and answers its reference. */
async function store(
	ctx: ActionCtx,
	mine: { workspaceId: Id<'workspaces'>; by: typeof actor.type },
	file: ArrayBuffer
): Promise<string> {
	let picture;
	try {
		picture = readPicture(new Uint8Array(file));
	} catch (e) {
		throw convexError(e);
	}
	const { type, w, h, bytes } = picture;
	const storageId = await ctx.storage.store(new Blob([bytes], { type }));
	const id = await ctx.runMutation(internal.pictures.keep, {
		...mine,
		storageId,
		type,
		w,
		h,
		size: bytes.length
	});
	return pictureRef(id, w, h);
}

/** Keeps a picture a person adds. Refusals: `picture_invalid`, `picture_too_large`. */
export const add = action({
	args: { workspaceId: v.id('workspaces'), data },
	returns: v.string(),
	handler: async (ctx, { workspaceId, data }): Promise<string> =>
		store(ctx, await ctx.runQuery(internal.pictures.forMember, { workspaceId }), data)
});

/** Keeps a picture an agent adds. */
export const addForAgent = action({
	args: { token: v.string(), data },
	returns: v.string(),
	handler: async (ctx, { token, data }): Promise<string> =>
		store(ctx, await ctx.runQuery(internal.pictures.forToken, { token }), data)
});

const whose = v.object({ workspaceId: v.id('workspaces'), by: actor });

export const forMember = internalQuery({
	args: { workspaceId: v.id('workspaces') },
	returns: whose,
	handler: async (ctx, { workspaceId }) => {
		const { user } = await requireMember(ctx, workspaceId);
		return { workspaceId, by: { kind: 'person' as const, userId: user._id } };
	}
});

export const forToken = internalQuery({
	args: { token: v.string() },
	returns: whose,
	handler: async (ctx, { token }) => {
		const row = await requireToken(ctx, token);
		return { workspaceId: row.workspaceId, by: { kind: 'agent' as const, tokenId: row._id } };
	}
});

export const keep = internalMutation({
	args: {
		workspaceId: v.id('workspaces'),
		by: actor,
		storageId: v.id('_storage'),
		type: v.string(),
		w: v.number(),
		h: v.number(),
		size: v.number()
	},
	returns: v.id('pictures'),
	handler: (ctx, args) => ctx.db.insert('pictures', { ...args, used: false })
});

// ── An address to send one to ──────────────────────────────────────────────────────────────

/**
 * An address good for one picture and ten minutes: an agent's shell can send a file there
 * without the agent's token, which only its MCP client knows. `secret` is made by the caller
 * (the door is the app's server); only its hash is kept.
 */
export const openDoor = mutation({
	args: { token: v.string(), secret: v.string() },
	returns: v.null(),
	handler: async (ctx, { token, secret }) => {
		const row = await requireToken(ctx, token);
		if (secret.length < 32) throw fail('token_too_short', 'The secret is too short.');
		await ctx.db.insert('pictureDoors', {
			tokenId: row._id,
			secretHash: sha256hex(secret),
			expiresAt: Date.now() + DOOR_MS
		});
		return null;
	}
});

/** Keeps the picture sent to such an address, which is then used up. */
export const addThroughDoor = action({
	args: { secret: v.string(), data },
	returns: v.string(),
	handler: async (ctx, { secret, data }): Promise<string> => {
		// Read first: a file that is no picture does not use the address up.
		try {
			readPicture(new Uint8Array(data));
		} catch (e) {
			throw convexError(e);
		}
		return store(ctx, await ctx.runMutation(internal.pictures.closeDoor, { secret }), data);
	}
});

export const closeDoor = internalMutation({
	args: { secret: v.string() },
	returns: whose,
	handler: async (ctx, { secret }) => {
		const door = await ctx.db
			.query('pictureDoors')
			.withIndex('by_secret_hash', (q) => q.eq('secretHash', sha256hex(secret)))
			.unique();
		const token = door && (await ctx.db.get('tokens', door.tokenId));
		if (!door || door.expiresAt <= Date.now() || !token || token.revokedAt) {
			throw fail(
				'picture_address_used',
				'This address is used up or too old. Ask picture_add for a new one.'
			);
		}
		await ctx.db.delete('pictureDoors', door._id);
		return { workspaceId: token.workspaceId, by: { kind: 'agent' as const, tokenId: token._id } };
	}
});

// ── Looking at one ─────────────────────────────────────────────────────────────────────────

const kept = v.object({ url: v.string(), type: v.string() });
const noPicture = () => fail('picture_not_found', 'No such picture.');

/**
 * Where the app's server reads a picture's file, for a member of its workspace. Not there, and
 * someone else's, answer the same.
 */
export const open = query({
	args: { id: v.string() },
	returns: kept,
	handler: async (ctx, { id }) => {
		const pictureId = ctx.db.normalizeId('pictures', id);
		const picture = pictureId && (await ctx.db.get('pictures', pictureId));
		if (!picture) throw noPicture();
		await requireMember(ctx, picture.workspaceId).catch(() => {
			throw noPicture();
		});
		const url = await ctx.storage.getUrl(picture.storageId);
		if (!url) throw noPicture();
		return { url, type: picture.type };
	}
});

/** The same for an agent of its workspace. */
export const openForAgent = query({
	args: { token: v.string(), name: v.string() },
	returns: kept,
	handler: async (ctx, { token, name }) => {
		const row = await requireToken(ctx, token);
		const picture = await pictureIn(ctx, row.workspaceId, name);
		const url = picture && (await ctx.storage.getUrl(picture.storageId));
		if (!url) throw noPicture();
		return { url, type: picture.type };
	}
});

/** The files of the pictures a tile names, for a copy of it (sharing.ts): its own, no others. */
export const ofTile = internalQuery({
	args: { artifactId: v.id('artifacts'), names: v.array(v.string()) },
	returns: v.array(
		v.object({ name: v.string(), storageId: v.id('_storage'), type: v.string(), size: v.number() })
	),
	handler: async (ctx, { artifactId, names }) => {
		const artifact = await ctx.db.get('artifacts', artifactId);
		const out = [];
		for (const name of artifact ? names : []) {
			const picture = await pictureIn(ctx, artifact!.workspaceId, name);
			if (!picture || !(await useOf(ctx, picture._id, artifactId))) continue;
			out.push({
				name,
				storageId: picture.storageId,
				type: picture.type,
				size: picture.size
			});
		}
		return out;
	}
});

// ── Clearing up ────────────────────────────────────────────────────────────────────────────

/** Deletes pictures no tile names, once they are a day old, and addresses nobody used. */
export const sweep = internalMutation({
	args: {},
	returns: v.null(),
	handler: async (ctx) => {
		const now = Date.now();
		const pictures = await ctx.db
			.query('pictures')
			.withIndex('by_used', (q) => q.eq('used', false).lt('_creationTime', now - DAY_MS))
			.take(SWEEP_STEP);
		for (const picture of pictures) {
			await ctx.storage.delete(picture.storageId);
			await ctx.db.delete('pictures', picture._id);
		}
		const doors = await ctx.db
			.query('pictureDoors')
			.withIndex('by_expires_at', (q) => q.lt('expiresAt', now))
			.take(SWEEP_STEP);
		for (const door of doors) await ctx.db.delete('pictureDoors', door._id);
		if (pictures.length === SWEEP_STEP || doors.length === SWEEP_STEP) {
			await ctx.scheduler.runAfter(0, internal.pictures.sweep, {});
		}
		return null;
	}
});
