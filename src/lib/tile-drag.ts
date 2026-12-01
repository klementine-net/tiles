import type { Id } from '#convex/_generated/dataModel.js';

/**
 * A tile dragged from a list (artifact-row) to a place in the rail (rail-drop): what travels
 * with it. The browser also gets the tile's address as a link, so a drop anywhere else (an
 * editor, another app) makes a link to it.
 */
export const TILE_DRAG = 'application/x-tiles-tile';

export type TileDrag = { id: Id<'artifacts'>; title: string; projectId?: Id<'projects'> };

export function startTileDrag(event: DragEvent, tile: TileDrag, href: string) {
	if (!event.dataTransfer) return;
	event.dataTransfer.setData(TILE_DRAG, JSON.stringify(tile));
	event.dataTransfer.setData('text/uri-list', new URL(href, location.href).href);
	event.dataTransfer.setData('text/plain', tile.title);
	event.dataTransfer.effectAllowed = 'copyMove';
}

/** Whether a drag carries a tile (its content can only be read on drop). */
export const carriesTile = (event: DragEvent) =>
	event.dataTransfer?.types.includes(TILE_DRAG) ?? false;

/** The tile a drop carries; nothing for anything else. */
export function readTileDrag(event: DragEvent): TileDrag | null {
	try {
		const raw = event.dataTransfer?.getData(TILE_DRAG);
		const tile = raw ? (JSON.parse(raw) as Partial<TileDrag>) : null;
		return tile && typeof tile.id === 'string' && typeof tile.title === 'string'
			? (tile as TileDrag)
			: null;
	} catch {
		return null;
	}
}
