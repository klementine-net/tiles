import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import {
	internalMutation,
	mutation,
	query,
	type MutationCtx,
	type QueryCtx
} from './_generated/server';
import { LIMITS } from '../src/lib/errors';
import { memberArtifact } from './lib/access';
import { fail } from './lib/errors';
import { QUIET_MS, SESSION_MS } from './lib/history';
import { actorName, liveOf, writeRecords, type Actor } from './lib/live';
import { actor } from './schema';

/**
 * A tile's history: a version is kept at the end of each editing session (lib/history.ts says
 * when) and for `LIMITS.historyDays` days; a tile's newest version is kept for good, so what
 * was there before its next change can always be restored. Restoring first keeps what is there
 * now as a version, so a restore can be undone by restoring that one.
 *
 * A version's records are copied in parts, step by step (a big tile does not fit one step).
 * One that takes several steps while the tile is being changed holds the records as they were
 * at each step: a blend of the moments in between. The changes made meanwhile open the next
 * session, so the version after it holds them all.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** A part holds at most this many records (one write's worth) … */
const PART_ROWS = LIMITS.liveWrite;
/** … and about this many bytes, well under the size of one row. */
const PART_BYTES = 600_000;
/** Versions listed at once; past them the list says there are more. */
const SHOWN = 200;
/** A restore that has not finished after this long is taken as failed. */
const RESTORE_STALE_MS = 10 * 60_000;
/** Versions dropped per step of the clean-up, and parts per step of dropping one. */
const DROP_STEP = 50;
const PART_STEP = 4;
/** Artifacts per step of the backfill. */
const BACKFILL_STEP = 50;

const encoder = new TextEncoder();
const bytesOf = (text: string) => encoder.encode(text).length;

const versionNotFound = () => fail('version_not_found', 'No such version of this artifact.');

/** The artifact's newest ready version. */
async function latestReady(ctx: QueryCtx, artifactId: Id<'artifacts'>) {
	return ctx.db
		.query('snapshots')
		.withIndex('by_artifact_and_state_and_taken_at', (q) =>
			q.eq('artifactId', artifactId).eq('state', 'ready')
		)
		.order('desc')
		.first();
}

async function headOf(ctx: QueryCtx, artifactId: Id<'artifacts'>) {
	return ctx.db
		.query('heads')
		.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
		.unique();
}

const actorKey = (by: Actor) => (by.kind === 'agent' ? `a:${by.tokenId}` : `p:${by.userId}`);

/** Who changed the artifact after `rev`: who changed it last, then the writers of its records. */
async function changersSince(ctx: QueryCtx, head: Doc<'heads'>, rev: number): Promise<Actor[]> {
	const found = new Map<string, Actor>();
	if (head.changedBy && head.rev > rev) found.set(actorKey(head.changedBy), head.changedBy);
	const rows = await ctx.db
		.query('records')
		.withIndex('by_artifact_and_rev', (q) => q.eq('artifactId', head.artifactId).gt('rev', rev))
		.take(LIMITS.liveWrite);
	for (const row of rows) {
		if (found.size >= 5) break;
		found.set(actorKey(row.by), row.by);
	}
	return [...found.values()];
}

/**
 * Starts keeping the artifact as it is now: the version's row (unlisted until its last part is
 * in) and the first copying step. The head's session is closed: the next change opens another.
 */
async function startSnapshot(
	ctx: MutationCtx,
	head: Doc<'heads'>,
	cause: Doc<'snapshots'>['cause'],
	then?: Doc<'snapshots'>['then']
): Promise<Id<'snapshots'>> {
	const previous = await latestReady(ctx, head.artifactId);
	const id = await ctx.db.insert('snapshots', {
		artifactId: head.artifactId,
		takenAt: Date.now(),
		rev: head.rev,
		schema: head.schema,
		cause,
		by: await changersSince(ctx, head, previous?.rev ?? 0),
		state: 'taking',
		parts: 0,
		latest: false,
		...(then ? { then } : {})
	});
	await ctx.db.patch('heads', head._id, { historyFrom: undefined });
	await ctx.scheduler.runAfter(0, internal.history.copyStep, { snapshotId: id, i: 0 });
	return id;
}

/**
 * Keeps the tile as it is now as a version, whatever its session: for support (before a risky
 * change by hand) and the end-to-end checks, which cannot wait out a session. Internal only.
 */
export const keep = internalMutation({
	args: { artifactId: v.id('artifacts') },
	returns: v.null(),
	handler: async (ctx, { artifactId }) => {
		const head = (await ctx.db.get('artifacts', artifactId)) && (await headOf(ctx, artifactId));
		if (head) await startSnapshot(ctx, head, 'edits');
		return null;
	}
});

/**
 * Ends the session the head's `historyFrom` marks, once nobody has changed the artifact for a
 * while (or it has gone on for long): keeps it as a version. Until then it waits again. A job
 * for an earlier session (closed by a restore meanwhile) stops.
 */
export const checkpoint = internalMutation({
	args: { artifactId: v.id('artifacts'), from: v.number() },
	returns: v.null(),
	handler: async (ctx, { artifactId, from }) => {
		const artifact = await ctx.db.get('artifacts', artifactId);
		const head = artifact && (await headOf(ctx, artifactId));
		if (!head || head.historyFrom !== from) return null;
		const now = Date.now();
		const quietAt = head.changedAt + QUIET_MS;
		if (now < quietAt && now - from < SESSION_MS) {
			await ctx.scheduler.runAfter(quietAt - now, internal.history.checkpoint, {
				artifactId,
				from
			});
			return null;
		}
		await startSnapshot(ctx, head, 'edits');
		return null;
	}
});

/** Copies the next part of a version's records; the last part makes the version ready. */
export const copyStep = internalMutation({
	args: { snapshotId: v.id('snapshots'), i: v.number(), after: v.optional(v.string()) },
	returns: v.null(),
	handler: async (ctx, { snapshotId, i, after }) => {
		const snapshot = await ctx.db.get('snapshots', snapshotId);
		if (!snapshot || snapshot.state !== 'taking') return null;
		const { artifactId } = snapshot;
		// Deleted for good meanwhile: what is copied so far goes with it (purge.ts).
		if (!(await ctx.db.get('artifacts', artifactId))) return null;
		const source = ctx.db
			.query('records')
			.withIndex('by_artifact_and_record', (q) =>
				after === undefined
					? q.eq('artifactId', artifactId)
					: q.eq('artifactId', artifactId).gt('recordId', after)
			);
		const records: { id: string; json: string }[] = [];
		let bytes = 0;
		let more = false;
		for await (const row of source) {
			const size = bytesOf(row.recordId) + bytesOf(row.json) + 32;
			if (records.length > 0 && (records.length >= PART_ROWS || bytes + size > PART_BYTES)) {
				more = true;
				break;
			}
			records.push({ id: row.recordId, json: row.json });
			bytes += size;
		}
		const last = more ? records[records.length - 1].id : undefined;
		await ctx.db.insert('snapshotParts', { snapshotId, artifactId, i, after, last, records });
		if (more) {
			await ctx.scheduler.runAfter(0, internal.history.copyStep, {
				snapshotId,
				i: i + 1,
				after: last
			});
			return null;
		}
		// The last part: the version is ready, and the artifact's newest unless a later one is.
		const previous = await latestReady(ctx, artifactId);
		const newest = !previous || previous.takenAt <= snapshot.takenAt;
		if (newest && previous?.latest)
			await ctx.db.patch('snapshots', previous._id, { latest: false });
		await ctx.db.patch('snapshots', snapshotId, { state: 'ready', parts: i + 1, latest: newest });
		// A restore was waiting for this copy of what was there before it.
		if (snapshot.then) {
			await ctx.scheduler.runAfter(0, internal.history.restoreStep, {
				artifactId,
				version: snapshot.then.restore,
				phase: 'remove',
				i: 0,
				by: snapshot.then.by
			});
		}
		return null;
	}
});

/** The artifact's records with ids in part `i`'s range (after `after`; up to `last` unless final). */
async function recordsInRange(
	ctx: QueryCtx,
	artifactId: Id<'artifacts'>,
	part: Doc<'snapshotParts'>,
	final: boolean
) {
	const { after, last } = part;
	return ctx.db
		.query('records')
		.withIndex('by_artifact_and_record', (q) => {
			const all = q.eq('artifactId', artifactId);
			if (after === undefined) return final || last === undefined ? all : all.lte('recordId', last);
			const from = all.gt('recordId', after);
			return final || last === undefined ? from : from.lte('recordId', last);
		})
		.take(LIMITS.liveRecords + 1);
}

/** Clears the head's restore mark, if this restore still holds it. */
async function endRestore(ctx: MutationCtx, artifactId: Id<'artifacts'>, version: Id<'snapshots'>) {
	const head = await headOf(ctx, artifactId);
	if (head?.restoring?.version === version) {
		await ctx.db.patch('heads', head._id, { restoring: undefined });
	}
}

/** Writes puts or removals in slices of what one write may hold, each one change. */
async function writeInSlices(
	ctx: MutationCtx,
	artifactId: Id<'artifacts'>,
	by: Actor,
	put: { id: string; json: string }[],
	remove: string[]
) {
	const total = Math.max(put.length, remove.length);
	for (let at = 0; at < total; at += LIMITS.liveWrite) {
		const artifact = (await ctx.db.get('artifacts', artifactId))!;
		await writeRecords(
			ctx,
			await liveOf(ctx, artifact),
			by,
			put.slice(at, at + LIMITS.liveWrite),
			remove.slice(at, at + LIMITS.liveWrite)
		);
	}
}

/**
 * Puts a version back, one part per step, in two passes: first the records the version does
 * not have are removed (every part's range), then the version's records are written where they
 * differ. Removals first, so the artifact never holds more records than it may on the way.
 * Each write is one change, so screens follow as they follow anyone's.
 */
export const restoreStep = internalMutation({
	args: {
		artifactId: v.id('artifacts'),
		version: v.id('snapshots'),
		phase: v.union(v.literal('remove'), v.literal('put')),
		i: v.number(),
		by: actor
	},
	returns: v.null(),
	handler: async (ctx, { artifactId, version: versionId, phase, i, by }) => {
		const version = await ctx.db.get('snapshots', versionId);
		// The version was dropped meanwhile (the clean-up, or the tile deleted for good).
		if (!version) {
			await endRestore(ctx, artifactId, versionId);
			return null;
		}
		const artifact = await ctx.db.get('artifacts', artifactId);
		const part = await ctx.db
			.query('snapshotParts')
			.withIndex('by_snapshot_and_i', (q) => q.eq('snapshotId', versionId).eq('i', i))
			.unique();
		if (!artifact || !part) {
			await endRestore(ctx, artifactId, versionId);
			return null;
		}
		const final = i === version.parts - 1;
		const current = await recordsInRange(ctx, artifactId, part, final);
		if (phase === 'remove') {
			const kept = new Set(part.records.map((r) => r.id));
			const remove = current.filter((r) => !kept.has(r.recordId)).map((r) => r.recordId);
			await writeInSlices(ctx, artifactId, by, [], remove);
		} else {
			const now = new Map(current.map((r) => [r.recordId, r.json]));
			const put = part.records.filter((r) => now.get(r.id) !== r.json);
			await writeInSlices(ctx, artifactId, by, put, []);
		}
		if (!final) {
			await ctx.scheduler.runAfter(0, internal.history.restoreStep, {
				artifactId,
				version: versionId,
				phase,
				i: i + 1,
				by
			});
		} else if (phase === 'remove') {
			await ctx.scheduler.runAfter(0, internal.history.restoreStep, {
				artifactId,
				version: versionId,
				phase: 'put',
				i: 0,
				by
			});
		} else {
			await endRestore(ctx, artifactId, versionId);
		}
		return null;
	}
});

const versionRow = v.object({
	id: v.id('snapshots'),
	takenAt: v.number(),
	cause: v.union(v.literal('edits'), v.literal('restore')),
	by: v.array(
		v.object({ kind: v.union(v.literal('agent'), v.literal('person')), name: v.string() })
	),
	/** The artifact has not changed since: this is what it holds now. */
	current: v.boolean()
});

/** A tile's versions, newest first, for a member of its workspace. */
export const list = query({
	args: { artifactId: v.string() },
	returns: v.object({ versions: v.array(versionRow), more: v.boolean(), restoring: v.boolean() }),
	handler: async (ctx, { artifactId }) => {
		const { artifact } = await memberArtifact(ctx, artifactId);
		const { head } = await liveOf(ctx, artifact);
		const rows = await ctx.db
			.query('snapshots')
			.withIndex('by_artifact_and_state_and_taken_at', (q) =>
				q.eq('artifactId', artifact._id).eq('state', 'ready')
			)
			.order('desc')
			.take(SHOWN + 1);
		const names = new Map<string, { kind: 'agent' | 'person'; name: string } | undefined>();
		const nameOf = async (by: Actor) => {
			const key = actorKey(by);
			if (!names.has(key)) names.set(key, await actorName(ctx, by));
			return names.get(key);
		};
		const versions = [];
		for (const [n, row] of rows.slice(0, SHOWN).entries()) {
			const by = [];
			for (const who of row.by) {
				const name = await nameOf(who);
				if (name) by.push(name);
			}
			versions.push({
				id: row._id,
				takenAt: row.takenAt,
				cause: row.cause,
				by,
				current: n === 0 && row.rev === head.rev
			});
		}
		const restoring =
			head.restoring !== undefined && Date.now() - head.restoring.since < RESTORE_STALE_MS;
		return { versions, more: rows.length > SHOWN, restoring };
	}
});

/**
 * Restores a version, for a member: what the tile holds now is kept as a version first (unless
 * the newest version already is it), then the version's records are put back step by step.
 * Returns the version that holds what was there before, so the restore can be undone.
 */
export const restore = mutation({
	args: { versionId: v.string() },
	returns: v.object({ before: v.id('snapshots') }),
	handler: async (ctx, { versionId }) => {
		const id = ctx.db.normalizeId('snapshots', versionId);
		const version = id && (await ctx.db.get('snapshots', id));
		if (!version || version.state !== 'ready') throw versionNotFound();
		const { artifact, user } = await memberArtifact(ctx, version.artifactId).catch(() => {
			throw versionNotFound();
		});
		const { head } = await liveOf(ctx, artifact);
		if (head.restoring && Date.now() - head.restoring.since < RESTORE_STALE_MS) {
			throw fail('restore_running', 'A version of this tile is being restored right now.');
		}
		if (version.schema !== head.schema) {
			throw fail('version_outdated', 'This version was kept in an older format of its kind.');
		}
		const by: Actor = { kind: 'person', userId: user._id };
		await ctx.db.patch('heads', head._id, {
			restoring: { version: version._id, since: Date.now() }
		});
		const latest = await latestReady(ctx, artifact._id);
		if (latest && latest.rev === head.rev) {
			await ctx.scheduler.runAfter(0, internal.history.restoreStep, {
				artifactId: artifact._id,
				version: version._id,
				phase: 'remove',
				i: 0,
				by
			});
			return { before: latest._id };
		}
		const before = await startSnapshot(ctx, head, 'restore', { restore: version._id, by });
		return { before };
	}
});

/** Deletes a version: its row now (so it leaves the list), its parts step by step. */
async function dropSnapshot(ctx: MutationCtx, snapshot: Doc<'snapshots'>) {
	await ctx.db.delete('snapshots', snapshot._id);
	await ctx.scheduler.runAfter(0, internal.history.dropParts, { snapshotId: snapshot._id });
}

export const dropParts = internalMutation({
	args: { snapshotId: v.id('snapshots') },
	returns: v.null(),
	handler: async (ctx, { snapshotId }) => {
		const parts = await ctx.db
			.query('snapshotParts')
			.withIndex('by_snapshot_and_i', (q) => q.eq('snapshotId', snapshotId))
			.take(PART_STEP);
		for (const part of parts) await ctx.db.delete('snapshotParts', part._id);
		if (parts.length === PART_STEP) {
			await ctx.scheduler.runAfter(0, internal.history.dropParts, { snapshotId });
		}
		return null;
	}
});

/** Drops versions older than `LIMITS.historyDays` days, except each tile's newest (crons.ts). */
export const expired = internalMutation({
	args: {},
	returns: v.null(),
	handler: async (ctx) => {
		const before = Date.now() - LIMITS.historyDays * DAY_MS;
		const rows = await ctx.db
			.query('snapshots')
			.withIndex('by_latest_and_taken_at', (q) => q.eq('latest', false).lt('takenAt', before))
			.take(DROP_STEP);
		for (const row of rows) await dropSnapshot(ctx, row);
		if (rows.length === DROP_STEP) await ctx.scheduler.runAfter(0, internal.history.expired, {});
		return null;
	}
});

/**
 * Gives every tile without a version a first one, so what it holds before its next change can
 * be restored (tiles made before history existed). Safe to run again: a tile with a version is
 * left alone. `npx convex run history:backfill` once per deployment.
 */
export const backfill = internalMutation({
	args: { cursor: v.optional(v.union(v.string(), v.null())) },
	returns: v.null(),
	handler: async (ctx, { cursor }) => {
		const page = await ctx.db
			.query('artifacts')
			.paginate({ numItems: BACKFILL_STEP, cursor: cursor ?? null });
		for (const artifact of page.page) {
			const any = await ctx.db
				.query('snapshots')
				.withIndex('by_artifact_and_state_and_taken_at', (q) => q.eq('artifactId', artifact._id))
				.first();
			if (any) continue;
			const head = await headOf(ctx, artifact._id);
			if (head) await startSnapshot(ctx, head, 'edits');
		}
		if (!page.isDone) {
			await ctx.scheduler.runAfter(0, internal.history.backfill, { cursor: page.continueCursor });
		}
		return null;
	}
});
