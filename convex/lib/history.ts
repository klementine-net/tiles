import { internal } from '../_generated/api';
import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

/*
 * When a version is kept (history.ts): at the end of an editing session. A session begins with
 * the first change after the last version and ends once nobody has changed the artifact for
 * `QUIET_MS`, or after `SESSION_MS` of changes without such a pause.
 */

/** A session ends after this long without a change. */
export const QUIET_MS = 5 * 60_000;
/** A session that goes on without a pause is kept as a version at least this often. */
export const SESSION_MS = 60 * 60_000;

/**
 * The first change after a version opens a session: one job is scheduled for it, which waits
 * until the session is over (history.checkpoint). Called from `bump`, which marks the head.
 */
export async function scheduleCheckpoint(
	ctx: MutationCtx,
	artifactId: Id<'artifacts'>,
	from: number
) {
	await ctx.scheduler.runAfter(QUIET_MS, internal.history.checkpoint, { artifactId, from });
}
