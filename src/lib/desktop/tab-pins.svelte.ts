import { getContext, setContext } from 'svelte';
import { inTab, tell } from './bridge.ts';

/**
 * Pinning a page's tab, for the tile menu's „Pin tab“. Only the desktop window has tabs: it
 * provides this to what stands in it (the rail, the row of tabs). A page in one of its tabs asks
 * the window through the bridge and hears back which pages are pinned (`heardPins`). In a
 * browser there are no tabs to pin, and `useTabPins` is null.
 */
export type TabPins = {
	/** Whether a tab on this page (a path of the app) is pinned. */
	pinned: (path: string) => boolean;
	/** Pins the tab on this page (opening one), or unpins it. */
	toggle: (path: string) => void;
};

const KEY = Symbol('tiles.tab-pins');

/** The desktop window's own pins, for what stands in it. */
export const provideTabPins = (pins: TabPins) => setContext(KEY, pins);

// What the window last said is pinned, in a page of one of its tabs.
const heard = $state({ paths: [] as string[] });

/** In a tab's page: the window says which pages are pinned (bridge `pins`). */
export function heardPins(paths: string[]) {
	heard.paths = paths;
}

/** Pinning tabs from here (call during init); null where there are no tabs (a browser). */
export function useTabPins(): TabPins | null {
	const own = getContext<TabPins | undefined>(KEY);
	if (own) return own;
	if (typeof window === 'undefined' || !inTab()) return null;
	return {
		pinned: (path) => heard.paths.includes(path),
		toggle: (path) => tell({ type: 'pin', url: path })
	};
}
