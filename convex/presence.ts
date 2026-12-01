import { Presence } from '@convex-dev/presence';
import { v } from 'convex/values';
import { components } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import { memberArtifact } from './lib/access';
import { hueIn, huesIn } from './lib/hues';
import { fail } from './lib/errors';
import {
	HEARTBEAT_MS,
	NOWHERE,
	POINTER_SELECTION,
	ownHue,
	pickHue,
	type Place
} from '../src/lib/live/presence';

/**
 * Who is in an artifact right now, through Convex's presence component (sessions kept alive by a
 * heartbeat, timed out after 2.5 times its interval). A room is an artifact, a member is our
 * user: both come from the access check, never from what a client sends. Besides being there,
 * a person says where they are (`place`): the record they are writing in (`at`: a document's
 * block, so the others leave it alone; a sheet's open cell), their caret in a document, their
 * pointer on a board, their cells in a sheet.
 */

const caret = v.object({ block: v.string(), offset: v.number() });
const pointer = v.object({
	page: v.string(),
	x: v.number(),
	y: v.number(),
	selection: v.array(v.string())
});
const cells = v.object({
	row: v.number(),
	col: v.number(),
	top: v.number(),
	left: v.number(),
	bottom: v.number(),
	right: v.number()
});
const placeShape = v.object({
	at: v.union(v.string(), v.null()),
	caret: v.union(caret, v.null()),
	pointer: v.union(pointer, v.null()),
	cells: v.union(cells, v.null())
});

const anId = (id: string) => id.length > 0 && id.length <= 120;
const aNumber = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e7;
const anIndex = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1e5;

/** Fails unless a place is one a screen can send: ids of 1 to 120 characters, sane numbers. */
function checkPlace({ at, caret, pointer, cells }: Place) {
	const ok =
		(at === null || anId(at)) &&
		(caret === null ||
			(anId(caret.block) &&
				Number.isInteger(caret.offset) &&
				caret.offset >= 0 &&
				caret.offset <= 1e6)) &&
		(pointer === null ||
			(anId(pointer.page) &&
				aNumber(pointer.x) &&
				aNumber(pointer.y) &&
				pointer.selection.length <= POINTER_SELECTION &&
				pointer.selection.every(anId))) &&
		(cells === null ||
			([cells.row, cells.col, cells.top, cells.left, cells.bottom, cells.right].every(anIndex) &&
				cells.top <= cells.bottom &&
				cells.left <= cells.right));
	if (!ok)
		throw fail('argument_invalid', 'A place with ids of 1 to 120 characters and sane numbers.');
}

/** A stored place as it is read back (older rows may lack parts: those are nowhere). */
function placeOf(data: unknown): Place {
	const d = (data ?? {}) as Partial<Place>;
	return {
		at: typeof d.at === 'string' ? d.at : null,
		caret: d.caret && typeof d.caret === 'object' ? d.caret : null,
		pointer: d.pointer && typeof d.pointer === 'object' ? d.pointer : null,
		cells: d.cells && typeof d.cells === 'object' ? d.cells : null
	};
}

const presence = new Presence<Id<'artifacts'>, Id<'users'>>(components.presence);

/** A screen is there: start or keep its session. Returns the token that ends it (`leave`). */
export const heartbeat = mutation({
	args: { artifactId: v.string(), sessionId: v.string() },
	returns: v.object({ sessionToken: v.string() }),
	handler: async (ctx, { artifactId, sessionId }) => {
		if (!sessionId || sessionId.length > 100) {
			throw fail('argument_invalid', 'A session id of 1 to 100 characters.');
		}
		const { artifact, user } = await memberArtifact(ctx, artifactId);
		const rooms = await presence.listUser(ctx, user._id, true);
		const returning = !rooms.some((r) => r.roomId === artifact._id);
		const { roomToken, sessionToken } = await presence.heartbeat(
			ctx,
			artifact._id,
			user._id,
			sessionId,
			HEARTBEAT_MS
		);
		// Coming back (or for the first time): where they were before is not theirs any more (a
		// screen that closed mid-sentence could not clear it). A second screen of someone who is
		// there keeps the first one's place.
		if (returning) {
			await presence.updateRoomUser(ctx, artifact._id, user._id, NOWHERE);
			// A hue for this visit, one nobody here has while there are enough; the others keep theirs.
			const others = (await presence.list(ctx, roomToken, 100))
				.filter((e) => e.online && e.userId !== user._id)
				.map((e) => e.userId);
			const hues = await huesIn(ctx, artifact._id);
			const hue = pickHue(
				user._id,
				others.flatMap((id) => hues.get(id)?.hue ?? [])
			);
			const mine = hues.get(user._id);
			if (mine) await ctx.db.patch('presenceHues', mine._id, { hue });
			else await ctx.db.insert('presenceHues', { artifactId: artifact._id, userId: user._id, hue });
		}
		const room = await ctx.db
			.query('presenceRooms')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifact._id))
			.unique();
		if (!room) await ctx.db.insert('presenceRooms', { artifactId: artifact._id, roomToken });
		return { sessionToken };
	}
});

/**
 * Says where the caller is in the artifact (see `Place`), all of it at once: the screen sends
 * its whole place every time. One place per person and artifact, whatever the number of their
 * screens.
 */
export const place = mutation({
	args: { artifactId: v.string(), place: placeShape },
	returns: v.null(),
	handler: async (ctx, args) => {
		checkPlace(args.place);
		const { artifact, user } = await memberArtifact(ctx, args.artifactId);
		await presence.updateRoomUser(ctx, artifact._id, user._id, args.place);
		return null;
	}
});

/**
 * Who is in the artifact now: everyone online but the caller, with their name, their place and
 * their hue (an index into the person hues, given when they arrived and kept while they are
 * there, the same on every screen). Bounded: a room lists at most a hundred people.
 */
export const list = query({
	args: { artifactId: v.string() },
	returns: v.array(
		v.object({
			userId: v.id('users'),
			name: v.string(),
			picture: v.optional(v.string()),
			hue: v.number(),
			...placeShape.fields
		})
	),
	handler: async (ctx, { artifactId }) => {
		const { artifact, user } = await memberArtifact(ctx, artifactId);
		const room = await ctx.db
			.query('presenceRooms')
			.withIndex('by_artifact', (q) => q.eq('artifactId', artifact._id))
			.unique();
		if (!room) return [];
		const present = (await presence.list(ctx, room.roomToken, 100)).filter((e) => e.online);
		const hues = await huesIn(ctx, artifact._id);
		const people = [];
		for (const entry of present) {
			if (entry.userId === user._id) continue;
			const person = await ctx.db.get('users', entry.userId);
			if (!person) continue;
			people.push({
				userId: person._id,
				name: person.name,
				picture: person.picture,
				hue: hues.get(entry.userId)?.hue ?? ownHue(entry.userId),
				...placeOf(entry.data)
			});
		}
		return people.sort((a, b) => a.name.localeCompare(b.name));
	}
});

/** The caller's own hue in the artifact (their face where they write a note). */
export const hue = query({
	args: { artifactId: v.string() },
	returns: v.number(),
	handler: async (ctx, { artifactId }) => {
		const { artifact, user } = await memberArtifact(ctx, artifactId);
		return hueIn(ctx, artifact._id, user._id);
	}
});

/**
 * A screen leaves: its session ends at once. Takes only the session's token (a secret the
 * heartbeat gave that screen), because a page that is closing sends it without its sign-in
 * (navigator.sendBeacon).
 */
export const leave = mutation({
	args: { sessionToken: v.string() },
	returns: v.null(),
	handler: async (ctx, { sessionToken }) => {
		await presence.disconnect(ctx, sessionToken);
		return null;
	}
});
