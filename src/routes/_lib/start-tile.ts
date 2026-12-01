import type { ConvexClient } from 'convex/browser';
import { api } from '#convex/_generated/api.js';
import type { Id } from '#convex/_generated/dataModel.js';
import { LIMITS } from '#lib/errors.js';
import { KIND, type Kind } from '#lib/kinds/index.js';

/**
 * Makes a new, empty tile of a kind and answers its id: filed in `projectId` when given,
 * named `title` when given (else its kind's „Untitled …“). The band on Home and ⌘K start
 * tiles through this, so a new one starts the same way everywhere.
 */
export async function startTile(
	client: ConvexClient,
	{
		workspaceId,
		projectId,
		kind,
		title
	}: { workspaceId: Id<'workspaces'>; projectId?: Id<'projects'>; kind: Kind; title?: string }
): Promise<Id<'artifacts'>> {
	const name = (title?.trim() || KIND[kind].untitled()).slice(0, LIMITS.title);
	return client.mutation(api.artifacts.create, {
		workspaceId,
		projectId,
		title: name,
		content: await KIND[kind].start(name)
	});
}
