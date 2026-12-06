import { getContext, setContext } from 'svelte';
import type { Id } from '#convex/_generated/dataModel.js';

/**
 * Where the tile on this page sits, as every kind's screen needs it for its bar: the places
 * above it (Home, then its project if it is filed in one) and what its menu acts on. The page
 * provides it; `filed` is undefined until the tile is known.
 */
export type Place = {
	readonly trail: { href: string; label: string }[];
	readonly filed:
		| {
				id: Id<'artifacts'>;
				workspaceId: Id<'workspaces'>;
				title: string;
				projectId?: Id<'projects'>;
				template: boolean;
				/** How many threads of comments on it are open. */
				openNotes: number;
		  }
		| undefined;
};

const KEY = Symbol('artifact-place');

export const providePlace = (place: Place) => setContext(KEY, place);
export const usePlace = () => getContext<Place>(KEY);
