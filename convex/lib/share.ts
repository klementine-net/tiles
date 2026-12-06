import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { env } from '../_generated/server';

/** Where copies go (share/), or nothing (`off`, or not set): this Tiles makes no links then. */
export const shareAddress = (): string | undefined => {
	const address = env.SHARE_URL?.trim();
	return address && address !== 'off' ? address : undefined;
};

/** The link a tile has, if it was shared: one tile has one link. */
export const shareOf = (ctx: QueryCtx, artifactId: Doc<'artifacts'>['_id']) =>
	ctx.db
		.query('shares')
		.withIndex('by_artifact', (q) => q.eq('artifactId', artifactId))
		.first();

/** How long after a tile went to the trash its link ends: an Undo in time keeps it. */
export const SHARE_GRACE_MS = 60_000;
