/*
 * The desktop window's tabs, as plain data: which pages are open, in which order, and which
 * one is in front. Every change is a function from one state to the next, so the rules can be
 * tested without a window (tests/tabs.test.ts). The screen is src/routes/desktop.
 *
 * A tab is one page of the app in a frame of its own. That is why it keeps what a page keeps
 * while another tab is in front: where it was scrolled, what was typed and not saved, what
 * Undo would take back.
 */

export type Tab = {
	/** Stable for the tab's life; never shown. */
	id: string;
	/** Where the tab is now: a path of this app, with its query and hash. */
	url: string;
	/** The page's title once it said one; empty until then. */
	title: string;
};

export type Tabs = { tabs: Tab[]; active: string };

// The rules that need nothing but a tab's id are Hyades' (@klementine/hyades/tabs).
export { activated, moved, shifted, stepped } from '@klementine/hyades/tabs';

/** Where a new tab starts. */
export const HOME = '/';

/** What the desktop window keeps on this device, so its tabs are there again after a restart. */
export const TABS_KEY = 'tiles.tabs';

const newId = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) =>
		b.toString(36).padStart(2, '0')
	).join('');

/** A path of this app: starts with one slash, and is not the window itself. */
export function ownPath(url: unknown): url is string {
	return (
		typeof url === 'string' &&
		url.startsWith('/') &&
		!url.startsWith('//') &&
		!url.startsWith('/\\') &&
		url.length <= 2000 &&
		!/^\/desktop(?:[/?#]|$)/.test(url)
	);
}

/** The window as it opens the first time: one tab on Home. */
export function fresh(): Tabs {
	const tab = { id: newId(), url: HOME, title: '' };
	return { tabs: [tab], active: tab.id };
}

/** A new tab behind the one it was opened from (or at the end), in front unless `background`. */
export function opened(
	state: Tabs,
	url: string,
	o: { after?: string; background?: boolean } = {}
): Tabs {
	const tab = { id: newId(), url: ownPath(url) ? url : HOME, title: '' };
	const at = state.tabs.findIndex((t) => t.id === o.after);
	const tabs = [...state.tabs];
	tabs.splice(at === -1 ? tabs.length : at + 1, 0, tab);
	return { tabs, active: o.background ? state.active : tab.id };
}

/**
 * A page brought forward from outside the window (src-tauri/src/background.rs): the tab that is
 * on it comes to the front (the one already there first), else a new one at the end.
 */
export function brought(state: Tabs, url: string): Tabs {
	if (!ownPath(url)) return state;
	const on = state.tabs.filter((t) => t.url.split(/[?#]/)[0] === url);
	const tab = on.find((t) => t.id === state.active) ?? on[0];
	if (!tab) return opened(state, url);
	return tab.id === state.active ? state : { ...state, active: tab.id };
}

/**
 * Without one tab. When it was in front, its right neighbour comes forward, else its left one.
 * The window never has no tab: closing the last one leaves a new tab on Home.
 */
export function closed(state: Tabs, id: string): Tabs {
	const at = state.tabs.findIndex((t) => t.id === id);
	if (at === -1) return state;
	const tabs = state.tabs.filter((t) => t.id !== id);
	if (tabs.length === 0) return fresh();
	const active = state.active === id ? tabs[Math.min(at, tabs.length - 1)].id : state.active;
	return { tabs, active };
}

/** What a tab's page said about itself: where it is now and what it is called. */
export function reported(state: Tabs, id: string, page: { url: string; title: string }): Tabs {
	const tab = state.tabs.find((t) => t.id === id);
	if (!tab || !ownPath(page.url)) return state;
	const title = page.title.slice(0, 200);
	if (tab.url === page.url && tab.title === title) return state;
	return {
		...state,
		tabs: state.tabs.map((t) => (t.id === id ? { ...t, url: page.url, title } : t))
	};
}

/** At most this many tabs come back after a restart; the rest of a damaged or huge list is left. */
const KEPT = 40;

/** The tabs as they are kept on the device. */
export const kept = (state: Tabs): string => JSON.stringify(state);

/**
 * The tabs that were kept, read back. Anything that is not a list of this app's own paths is
 * dropped tab by tab; when nothing usable is left, the window opens fresh.
 */
export function restored(raw: string | null | undefined): Tabs {
	if (!raw) return fresh();
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return fresh();
	}
	const list = (data as { tabs?: unknown } | null)?.tabs;
	if (!Array.isArray(list)) return fresh();
	const seen = new Set<string>();
	const tabs: Tab[] = [];
	for (const entry of list.slice(0, KEPT)) {
		const t = entry as Partial<Tab> | null;
		if (!t || typeof t.id !== 'string' || !t.id || seen.has(t.id) || !ownPath(t.url)) continue;
		seen.add(t.id);
		tabs.push({
			id: t.id,
			url: t.url,
			title: typeof t.title === 'string' ? t.title.slice(0, 200) : ''
		});
	}
	if (tabs.length === 0) return fresh();
	const active = (data as { active?: unknown }).active;
	return { tabs, active: tabs.some((t) => t.id === active) ? (active as string) : tabs[0].id };
}

/** A page's title as the tab shows it: without the app's name behind it. */
export function tabTitle(title: string, brand: string): string {
	const suffix = ` · ${brand}`;
	return title.endsWith(suffix) ? title.slice(0, -suffix.length) : title === brand ? '' : title;
}
