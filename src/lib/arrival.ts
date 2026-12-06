/*
 * What a tile's page does as it opens, when it was opened to do it: show its History, or
 * export it (the tile menu's „Version history“ and „Export“ chosen on a row, a tab or in the
 * rail, where the tile is not open yet). Kept in the session's storage, which a page shares with
 * the frames of the desktop window around it, so the rail there reaches the tab's page too. It
 * is read once, by the tile it names, and only for a little while: a tile that never opened
 * does not do it later.
 */

import type { PanelView } from './side-panel.svelte.js';

/** What the opening tile does. */
export type Arrival = { panel?: PanelView; export?: string };

const STORE = 'tiles.arrival';
/** Long enough for a tile to open, short enough that nobody is surprised by it later. */
const FRESH_MS = 20_000;

/** The tile `id` does this when its page opens next. */
export function arriveWith(id: string, what: Arrival): void {
	try {
		sessionStorage.setItem(STORE, JSON.stringify({ id, at: Date.now(), ...what }));
	} catch {
		// No storage: the tile simply opens.
	}
}

/** What the tile `id` was opened to do, once; null when nothing (or another tile's). */
export function arrived(id: string, now = Date.now()): Arrival | null {
	let raw: string | null;
	try {
		raw = sessionStorage.getItem(STORE);
	} catch {
		return null;
	}
	if (!raw) return null;
	let data: { id?: unknown; at?: unknown; panel?: unknown; export?: unknown };
	try {
		data = JSON.parse(raw);
	} catch {
		sessionStorage.removeItem(STORE);
		return null;
	}
	if (typeof data.at !== 'number' || now - data.at > FRESH_MS) {
		sessionStorage.removeItem(STORE);
		return null;
	}
	if (data.id !== id) return null;
	sessionStorage.removeItem(STORE);
	const panel = ['info', 'history', 'comments'].includes(data.panel as string)
		? (data.panel as PanelView)
		: undefined;
	return { panel, export: typeof data.export === 'string' ? data.export : undefined };
}
