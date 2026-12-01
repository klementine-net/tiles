import type { Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { ownHue } from '../../src/lib/live/presence';

/*
 * A person's hue in an artifact (an index into the theme's person hues): the one they were given
 * when they last arrived there (`presenceHues`), else the one their id asks for. Their face, caret,
 * pointer, cells and notes in that artifact all take it, so one person is one colour on a screen.
 */

/** Every hue given in an artifact, by person (bounded: the artifact's own rows). */
export async function huesIn(ctx: QueryCtx, artifactId: Id<'artifacts'>) {
	const rows = await ctx.db
		.query('presenceHues')
		.withIndex('by_artifact_and_user', (q) => q.eq('artifactId', artifactId))
		.take(500);
	return new Map(rows.map((r) => [r.userId as string, r]));
}

/** One person's hue in an artifact. */
export async function hueIn(ctx: QueryCtx, artifactId: Id<'artifacts'>, userId: Id<'users'>) {
	const row = await ctx.db
		.query('presenceHues')
		.withIndex('by_artifact_and_user', (q) => q.eq('artifactId', artifactId).eq('userId', userId))
		.unique();
	return row?.hue ?? ownHue(userId);
}
