import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { LIMITS } from '../../src/lib/errors';
import { KIND_RECORDS, RECORD_TYPES, type LiveKind } from '../../src/lib/kinds/records';
import { scheduleRefresh } from '../search';
import { scheduleCheckpoint } from './history';
import { fail } from './errors';
import { notePictures } from './pictures';

/**
 * What both sides of a live artifact (a board, a sheet) share: a member's browser
 * (convex/live.ts) and an agent (convex/agent.ts) read and write the same rows through these,
 * so the rules live once.
 */

export type Actor = Doc<'records'>['by'];

/** One record as it travels: its id and the record itself as JSON text. */
export type RecordInput = { id: string; json: string };

export type LiveArtifact = Doc<'artifacts'> & { kind: LiveKind };

/** A live artifact with its moving part. */
export type Live = { artifact: LiveArtifact; head: Doc<'heads'> };

/** A live write moves the artifact's `updatedAt` (what lists sort by) at most this often. */
const TOUCH_MS = 60_000;

/** Removals are kept for this many revisions; one write cleans up at most this many older ones. */
const KEEP_REVS = 5_000;
const CLEAN_STEP = 100;

/** One step of a copy holds at most this many records and this much JSON text. */
const COPY_ROWS = 500;
const COPY_CHARS = 2_000_000;

/** Fails unless the artifact is changed in place (and, with `kind`, is of that kind). */
export function requireLive(artifact: Doc<'artifacts'>, kind?: LiveKind): LiveArtifact {
	if (!KIND_RECORDS[artifact.kind].live) {
		throw fail('kind_mismatch', `This artifact is a ${artifact.kind}; it is not changed in place.`);
	}
	if (kind && artifact.kind !== kind) {
		throw fail('kind_mismatch', `This artifact is a ${artifact.kind}, not a ${kind}.`);
	}
	return artifact as LiveArtifact;
}

/** The live artifact with its head (and, with `kind`, of that kind). */
export async function liveOf(
	ctx: QueryCtx,
	artifact: Doc<'artifacts'>,
	kind?: LiveKind
): Promise<Live> {
	const live = requireLive(artifact, kind);
	const head = await ctx.db
		.query('heads')
		.withIndex('by_artifact', (q) => q.eq('artifactId', artifact._id))
		.unique();
	// Every live artifact is created with its head; this only fails on broken data.
	if (!head) throw fail('head_missing', 'The artifact has no content.');
	return { artifact: live, head };
}

/** Starts a live artifact's content: the head its records are counted on. */
export async function startLive(
	ctx: MutationCtx,
	artifactId: Id<'artifacts'>,
	schema: number
): Promise<Doc<'heads'>> {
	const id = await ctx.db.insert('heads', {
		artifactId,
		rev: 0,
		recordCount: 0,
		schema,
		changedAt: Date.now()
	});
	// Its first words are gathered for search once the first minute of writing is over; after
	// that, each move of `updatedAt` (bump) schedules the next gathering.
	await scheduleRefresh(ctx, artifactId);
	return (await ctx.db.get('heads', id))!;
}

/** The artifact's records with the revision each last changed at. */
export async function readRecords(ctx: QueryCtx, artifactId: Id<'artifacts'>) {
	const rows = await ctx.db
		.query('records')
		.withIndex('by_artifact_and_record', (q) => q.eq('artifactId', artifactId))
		.take(LIMITS.liveRecords + 1);
	return rows.map((r) => ({ id: r.recordId, json: r.json, rev: r.rev }));
}

/** The name to show for an agent or a person. */
export async function actorName(
	ctx: QueryCtx,
	by: Actor | undefined
): Promise<{ kind: 'agent' | 'person'; name: string } | undefined> {
	if (!by) return undefined;
	if (by.kind === 'agent') {
		const token = await ctx.db.get('tokens', by.tokenId);
		return { kind: 'agent', name: token?.name ?? 'An agent' };
	}
	const user = await ctx.db.get('users', by.userId);
	return { kind: 'person', name: user?.name ?? 'Someone' };
}

/**
 * A record must be of a type its kind keeps and carry the id it is filed under. What is inside
 * is the kind's own business: the engine or the model that made it checks that.
 */
function checkRecord(kind: LiveKind, { id, json }: RecordInput) {
	if (!id || id.length > 120) {
		throw fail('record_invalid', 'A record needs an id of 1 to 120 characters.');
	}
	if (json.length > LIMITS.recordJson) {
		throw fail('record_invalid', `Record ${id} is larger than ${LIMITS.recordJson} characters.`);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch {
		throw fail('record_invalid', `Record ${id} is not valid JSON.`);
	}
	const record = parsed as { id?: unknown; type?: unknown } | null;
	if (
		!record ||
		typeof record !== 'object' ||
		record.id !== id ||
		typeof record.type !== 'string' ||
		!RECORD_TYPES[kind].includes(record.type)
	) {
		throw fail(
			'record_invalid',
			`Record ${id} must carry that id and be one of: ${RECORD_TYPES[kind].join(', ')}.`
		);
	}
}

/**
 * The stored rows for some record ids, by id. A few are looked up one by one; for many, the
 * artifact's rows are read once, so a large write stays far below the limit on how many queries
 * one function may make.
 */
export async function rowsById(
	ctx: QueryCtx,
	artifactId: Id<'artifacts'>,
	ids: Iterable<string>
): Promise<Map<string, Doc<'records'>>> {
	const wanted = new Set(ids);
	const found = new Map<string, Doc<'records'>>();
	if (wanted.size > 64) {
		const rows = await ctx.db
			.query('records')
			.withIndex('by_artifact_and_record', (q) => q.eq('artifactId', artifactId))
			.take(LIMITS.liveRecords + 1);
		for (const row of rows) if (wanted.has(row.recordId)) found.set(row.recordId, row);
		return found;
	}
	for (const id of wanted) {
		const row = await ctx.db
			.query('records')
			.withIndex('by_artifact_and_record', (q) => q.eq('artifactId', artifactId).eq('recordId', id))
			.unique();
		if (row) found.set(id, row);
	}
	return found;
}

/**
 * Moves the head on by one change, and the artifact's `updatedAt` with it when that is due:
 * lists read the artifact row, so a sheet that saves every keystroke must not re-run them all.
 */
async function bump(ctx: MutationCtx, { artifact, head }: Live, by: Actor, recordCount: number) {
	const now = Date.now();
	const rev = head.rev + 1;
	// The first change after a version opens the session the next one keeps (lib/history.ts).
	const opens = head.historyFrom === undefined;
	await ctx.db.patch('heads', head._id, {
		rev,
		recordCount,
		changedBy: by,
		changedAt: now,
		...(opens ? { historyFrom: now } : {})
	});
	if (opens) await scheduleCheckpoint(ctx, artifact._id, now);
	if (now - artifact.updatedAt >= TOUCH_MS) {
		await ctx.db.patch('artifacts', artifact._id, { updatedAt: now });
		// Search reads its words again once this minute's changes are in (search.ts).
		await scheduleRefresh(ctx, artifact._id);
	}
	return rev;
}

/**
 * Writes records to a live artifact and removes others, as one change: the head's `rev` goes up
 * by one and every row written carries it. Last write wins per record. Returns the new `rev`.
 */
export async function writeRecords(
	ctx: MutationCtx,
	live: Live,
	by: Actor,
	put: RecordInput[],
	remove: string[]
): Promise<number> {
	const { artifact, head } = live;
	if (put.length + remove.length > LIMITS.liveWrite) {
		throw fail('artifact_too_large', `One write holds at most ${LIMITS.liveWrite} records.`);
	}
	const rev = head.rev + 1;
	let count = head.recordCount;
	// The last entry for an id is the one that counts.
	const latest = new Map(put.map((r) => [r.id, r]));
	const rows = await rowsById(ctx, artifact._id, [...remove, ...latest.keys()]);

	for (const id of new Set(remove)) {
		const existing = rows.get(id);
		if (!existing || latest.has(id)) continue;
		await ctx.db.delete('records', existing._id);
		// What tells the screens following the changes that it is gone.
		await ctx.db.insert('removals', { artifactId: artifact._id, recordId: id, rev });
		count--;
	}
	for (const record of latest.values()) {
		checkRecord(artifact.kind, record);
		const existing = rows.get(record.id);
		if (existing) {
			await ctx.db.patch('records', existing._id, { json: record.json, rev, by });
		} else {
			await ctx.db.insert('records', {
				artifactId: artifact._id,
				recordId: record.id,
				json: record.json,
				rev,
				by
			});
			count++;
		}
	}
	if (count > LIMITS.liveRecords) {
		throw fail(
			'artifact_too_large',
			`A ${artifact.kind} holds at most ${LIMITS.liveRecords} records.`
		);
	}
	await notePictures(ctx, artifact, latest.values());
	await cleanRemovals(ctx, live, rev);
	return bump(ctx, live, by, count);
}

/**
 * Removals older than `KEEP_REVS` revisions go, a few with every write, and the head's
 * `horizon` says up to where (a screen that far behind reads the artifact whole).
 */
async function cleanRemovals(ctx: MutationCtx, { artifact, head }: Live, rev: number) {
	const cutoff = rev - KEEP_REVS;
	if (cutoff <= (head.horizon ?? 0)) return;
	const old = await ctx.db
		.query('removals')
		.withIndex('by_artifact_and_rev', (q) => q.eq('artifactId', artifact._id).lte('rev', cutoff))
		.take(CLEAN_STEP);
	if (old.length === 0) return;
	for (const removal of old) await ctx.db.delete('removals', removal._id);
	await ctx.db.patch('heads', head._id, { horizon: old[old.length - 1].rev });
}

/** At most this many changed records are sent to a screen at once; more means: read it whole. */
export const CHANGES_LIMIT = LIMITS.liveWrite;

/**
 * What changed in a live artifact after `since`: the records written since (as they are now)
 * and the ids of those removed since. `reset` when the screen should read the artifact whole
 * instead: it is too far behind (past the horizon, or more changed than one answer holds).
 */
export async function changesSince(ctx: QueryCtx, { artifact, head }: Live, since: number) {
	if (since > head.rev || since < (head.horizon ?? 0))
		return { reset: true as const, rev: head.rev };
	const changed = await ctx.db
		.query('records')
		.withIndex('by_artifact_and_rev', (q) => q.eq('artifactId', artifact._id).gt('rev', since))
		.take(CHANGES_LIMIT + 1);
	const removed = await ctx.db
		.query('removals')
		.withIndex('by_artifact_and_rev', (q) => q.eq('artifactId', artifact._id).gt('rev', since))
		.take(CHANGES_LIMIT + 1);
	if (changed.length > CHANGES_LIMIT || removed.length > CHANGES_LIMIT) {
		return { reset: true as const, rev: head.rev };
	}
	// A record removed and written again since is there: it is among the changed ones.
	const present = new Set(changed.map((r) => r.recordId));
	return {
		reset: false as const,
		rev: head.rev,
		changed: changed.map((r) => ({ id: r.recordId, json: r.json, rev: r.rev })),
		removed: [...new Set(removed.map((r) => r.recordId))].filter((id) => !present.has(id))
	};
}

/**
 * One step of copying a live artifact's records into another (a fresh one of the same kind):
 * the next records after `after`, as many as one change may hold. Returns the id to go on
 * after, or undefined once everything is across. The source is read as it is at each step, so
 * a source that changes during a long copy is copied as of somewhere in between.
 */
export async function copyRecords(
	ctx: MutationCtx,
	fromId: Id<'artifacts'>,
	to: Live,
	by: Actor,
	after: string | undefined
): Promise<string | undefined> {
	const source = ctx.db
		.query('records')
		.withIndex('by_artifact_and_record', (q) =>
			after === undefined
				? q.eq('artifactId', fromId)
				: q.eq('artifactId', fromId).gt('recordId', after)
		);
	const rev = to.head.rev + 1;
	let rows = 0;
	let chars = 0;
	let last: string | undefined;
	let more = false;
	const copied: { json: string }[] = [];
	for await (const row of source) {
		if (rows >= COPY_ROWS || chars + row.json.length > COPY_CHARS) {
			more = true;
			break;
		}
		await ctx.db.insert('records', {
			artifactId: to.artifact._id,
			recordId: row.recordId,
			json: row.json,
			rev,
			by
		});
		copied.push(row);
		rows++;
		chars += row.json.length;
		last = row.recordId;
	}
	await notePictures(ctx, to.artifact, copied);
	if (rows > 0) await bump(ctx, to, by, to.head.recordCount + rows);
	return more ? last : undefined;
}
