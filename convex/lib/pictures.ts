import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { refsIn } from '../../src/lib/pictures/ref';

/*
 * Which tile names which picture (the table `pictureUses`). Whatever writes records says what it
 * wrote (lib/live.ts); whatever deletes a tile for good lets go (purge.ts).
 */

/** The picture behind a reference's name, if it belongs to the workspace. */
export async function pictureIn(
	ctx: QueryCtx,
	workspaceId: Id<'workspaces'>,
	name: string
): Promise<Doc<'pictures'> | null> {
	const id = ctx.db.normalizeId('pictures', name);
	const picture = id && (await ctx.db.get('pictures', id));
	return picture && picture.workspaceId === workspaceId ? picture : null;
}

export const useOf = (ctx: QueryCtx, pictureId: Id<'pictures'>, artifactId: Id<'artifacts'>) =>
	ctx.db
		.query('pictureUses')
		.withIndex('by_picture_and_artifact', (q) =>
			q.eq('pictureId', pictureId).eq('artifactId', artifactId)
		)
		.first();

/**
 * Notes the pictures these records name as used by the tile. A name that is no picture of its
 * workspace stays a name: it shows nothing, here or in a copy.
 */
export async function notePictures(
	ctx: MutationCtx,
	artifact: Doc<'artifacts'>,
	records: Iterable<{ json: string }>
) {
	const names = new Set<string>();
	for (const { json } of records) for (const { name } of refsIn(json)) names.add(name);
	for (const name of names) {
		const picture = await pictureIn(ctx, artifact.workspaceId, name);
		if (!picture || (await useOf(ctx, picture._id, artifact._id))) continue;
		await ctx.db.insert('pictureUses', { pictureId: picture._id, artifactId: artifact._id });
		if (!picture.used) await ctx.db.patch('pictures', picture._id, { used: true });
	}
}

/** A tile that is gone lets go of a picture; without another tile it is nobody's. */
export async function dropUse(ctx: MutationCtx, use: Doc<'pictureUses'>) {
	await ctx.db.delete('pictureUses', use._id);
	const other = await ctx.db
		.query('pictureUses')
		.withIndex('by_picture_and_artifact', (q) => q.eq('pictureId', use.pictureId))
		.first();
	if (!other && (await ctx.db.get('pictures', use.pictureId))) {
		await ctx.db.patch('pictures', use.pictureId, { used: false });
	}
}
