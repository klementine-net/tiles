import { getContext, setContext, untrack } from 'svelte';

/** One way to export the open tile (a sheet's file, or CSV). */
export type ExportWay = { id: string; label: string; run: () => void; disabled?: boolean };

/** What a kind's screen offers: its ways, and whether its content is there to export. */
type Offer = () => { ready: boolean; ways: ExportWay[] };

/**
 * The open tile's ways to export it. Only its kind's screen can write its file, so the screen
 * offers them (`offerExport`) and the tile menu runs them (Export, and ⌘K through the menu).
 * An export asked for on the way here (arrival.ts) waits in `pending` until the content is
 * there. The tile's page provides it.
 */
export class TileExport {
	#offer = $state.raw<Offer | null>(null);
	/** An export asked for before the tile could do it: a way's id. */
	pending = $state<string | null>(null);

	get ways(): ExportWay[] {
		return this.#offer?.().ways ?? [];
	}

	get ready(): boolean {
		return this.#offer?.().ready ?? false;
	}

	/** Called by the kind's screen; returns what takes the offer back. */
	offer(offer: Offer): () => void {
		this.#offer = offer;
		return () => {
			if (this.#offer === offer) this.#offer = null;
		};
	}

	/** Runs the way `id`; a kind with one way runs it whatever was asked. */
	run(id: string) {
		const ways = this.ways;
		const way = ways.find((w) => w.id === id) ?? (ways.length === 1 ? ways[0] : undefined);
		if (way && !way.disabled) way.run();
	}
}

const KEY = Symbol('tile-export');

export const provideTileExport = () => setContext(KEY, new TileExport());
/** The tile page's exports; undefined outside a tile's page. */
export const useTileExport = () => getContext<TileExport | undefined>(KEY);

/**
 * In a kind's screen: its ways to export the tile, for the tile menu. An export asked for on
 * the way here runs once `ready` holds.
 *
 * @example
 * offerExport(() => ({ ready: live.loaded, ways: [{ id: 'file', label: m.action_download(), run: download }] }));
 */
export function offerExport(offer: Offer) {
	const exports = useTileExport();
	if (!exports) return;
	$effect(() => exports.offer(offer));
	$effect(() => {
		const id = exports.pending;
		if (!id || !exports.ready) return;
		exports.pending = null;
		untrack(() => exports.run(id));
	});
}
