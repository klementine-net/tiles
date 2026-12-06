import { getContext, setContext } from 'svelte';

/** What the panel beside a tile shows. */
export type PanelView = 'info' | 'history' | 'comments';

const VIEWS: readonly PanelView[] = ['info', 'history', 'comments'];
const isView = (value: unknown): value is PanelView => VIEWS.includes(value as PanelView);

/** A view to show when the next tile's page opens (the tile menu's „Version history“ on a row). */
let onArrival: PanelView | null = null;

/** Opens this view on the tile page that opens next. */
export function showOnArrival(view: PanelView) {
	onArrival = view;
}

/**
 * The panel beside a tile: its Comments or its Info (the bar's two keys, place-menu) or its
 * History (the tile menu's „Version history“), one at a time. The tile's page provides it. What it shows is kept
 * on this device for wide windows; on a narrow one it covers the tile, so it starts closed
 * there unless it was asked for.
 */
export class SidePanel {
	view = $state<PanelView | null>(null);
	/**
	 * It was opened here with the pointer, so it comes in from its side. Kept open from the last
	 * visit, changed to its other view, or opened with a key, it is simply there.
	 */
	arrives = $state(false);

	get open() {
		return this.view !== null;
	}

	/** What this device kept (on a wide window), or what was asked for on the way here. */
	load() {
		if (onArrival) {
			this.view = onArrival;
			onArrival = null;
			return;
		}
		try {
			if (matchMedia('(min-width: 861px)').matches) {
				const kept = localStorage.getItem(STORE);
				this.view = isView(kept) ? kept : null;
			}
		} catch {
			// No storage: closed.
		}
	}

	/** Shows this view, or closes the panel when it shows it already. */
	toggle(view: PanelView) {
		this.show(this.view === view ? null : view);
	}

	/** Shows this view; null closes the panel. */
	show(view: PanelView | null) {
		this.arrives =
			!this.open && view !== null && document.documentElement.dataset.modality !== 'keyboard';
		this.view = view;
		try {
			if (matchMedia('(min-width: 861px)').matches) localStorage.setItem(STORE, view ?? '');
		} catch {
			// No storage: it holds until the page is left.
		}
	}
}

const STORE = 'tiles.panel';
const KEY = Symbol('side-panel');

export const provideSidePanel = () => setContext(KEY, new SidePanel());
/** The tile page's panel; undefined outside a tile's page. */
export const useSidePanel = () => getContext<SidePanel | undefined>(KEY);
