import { getContext, setContext } from 'svelte';

/**
 * What the rail's places and keys act on, where that is not the page the rail is part of. In
 * the app's own window nothing is provided: a link goes where links go, Search and Settings
 * open over the page. In the desktop window the rail stands beside the tabs, so it acts on
 * the tab in front (src/routes/desktop/_lib/desktop-window.svelte provides this).
 */
export type RailActs = {
	/** The path the rail marks as where the person is. */
	path: () => string;
	/** A place was chosen: shown in the tab in front, or in a tab of its own. */
	go: (href: string, how: { tab: boolean; background: boolean }) => void;
	find: () => void;
	settings: () => void;
	/** Back and Forward: the desktop window has no browser around it to offer them. */
	back: () => void;
	forward: () => void;
	/** The system's own window buttons lie over the rail's start (a Mac). */
	systemKeys: boolean;
};

const KEY = Symbol('tiles.rail-acts');

export const provideRailActs = (acts: RailActs) => setContext(KEY, acts);
export const railActs = (): RailActs | undefined => getContext(KEY);
