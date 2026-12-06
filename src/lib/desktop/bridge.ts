/*
 * What a tab's page tells the desktop window around it (src/routes/desktop). Both are pages of
 * this app on the same address, so it is `postMessage` between a frame and its parent, checked
 * on both ends: the window only listens to its own frames, and a page only speaks when the
 * window around it is the desktop window.
 *
 *   here   where the page is now and what it is called; `traversal` when Back or Forward led there
 *   open   a link was asked to open in a tab of its own (Ctrl or ⌘ click, the middle button)
 *   key    a key of the window was pressed while the page had the keys (the tab keys, the sidebar's)
 *   pin    pin the tab on this page of the app, opening one, or unpin it (the tile menu's „Pin tab“)
 *
 * And what the window tells the page of a tab, because the sidebar stands in the window beside
 * the tabs and acts on the tab in front:
 *
 *   go     show this page of the app (a place in the sidebar was chosen)
 *   do     open Search or Settings over the page
 *   pins   which pages of the app have a pinned tab (for the tile menu's „Pin tab“ or „Unpin tab“)
 */
import { ownPath } from './tabs.ts';

export const BRIDGE = 'tiles-tabs';

/** The window's own address. A tab never shows it. */
export const DESKTOP_PATH = '/desktop';

/** `earlier` and `later` move the tab in front one place in the row. */
export type TabKey = 'new' | 'close' | 'next' | 'previous' | 'earlier' | 'later' | 'rail';

export type FromTab =
	| { bridge: typeof BRIDGE; type: 'here'; url: string; title: string; traversal: boolean }
	| { bridge: typeof BRIDGE; type: 'open'; url: string; background: boolean }
	| { bridge: typeof BRIDGE; type: 'key'; key: TabKey }
	| { bridge: typeof BRIDGE; type: 'pin'; url: string };

const KEYS: readonly TabKey[] = ['new', 'close', 'next', 'previous', 'earlier', 'later', 'rail'];

/** A message as one of the four, or null: anything else is not a tab's word. */
export function fromTab(data: unknown): FromTab | null {
	const d = data as Record<string, unknown> | null;
	if (!d || typeof d !== 'object' || d.bridge !== BRIDGE) return null;
	if (d.type === 'here' && ownPath(d.url) && typeof d.title === 'string') {
		return {
			bridge: BRIDGE,
			type: 'here',
			url: d.url,
			title: d.title,
			traversal: d.traversal === true
		};
	}
	if (d.type === 'open' && ownPath(d.url)) {
		return { bridge: BRIDGE, type: 'open', url: d.url, background: d.background === true };
	}
	if (d.type === 'key' && KEYS.includes(d.key as TabKey)) {
		return { bridge: BRIDGE, type: 'key', key: d.key as TabKey };
	}
	if (d.type === 'pin' && ownPath(d.url)) return { bridge: BRIDGE, type: 'pin', url: d.url };
	return null;
}

/** Whether this page is a tab of the desktop window (browser only). */
export function inTab(): boolean {
	try {
		return window.parent !== window && window.parent.location.pathname === DESKTOP_PATH;
	} catch {
		// A parent on another address: not ours to read, and not the desktop window.
		return false;
	}
}

/** One of the words without its `bridge` mark, which `tell` adds. */
type Said<T> = T extends unknown ? Omit<T, 'bridge'> : never;

/** Says something to the desktop window. Call only where `inTab()` holds. */
export function tell(message: Said<FromTab>): void {
	window.parent.postMessage({ bridge: BRIDGE, ...message }, location.origin);
}

export type ToTab =
	| { bridge: typeof BRIDGE; type: 'go'; url: string }
	| { bridge: typeof BRIDGE; type: 'do'; what: 'find' | 'settings' }
	| { bridge: typeof BRIDGE; type: 'pins'; urls: string[] };

/** A message as one of the window's three, or null. */
export function toTab(data: unknown): ToTab | null {
	const d = data as Record<string, unknown> | null;
	if (!d || typeof d !== 'object' || d.bridge !== BRIDGE) return null;
	if (d.type === 'go' && ownPath(d.url)) return { bridge: BRIDGE, type: 'go', url: d.url };
	if (d.type === 'do' && (d.what === 'find' || d.what === 'settings')) {
		return { bridge: BRIDGE, type: 'do', what: d.what };
	}
	if (d.type === 'pins' && Array.isArray(d.urls)) {
		return { bridge: BRIDGE, type: 'pins', urls: d.urls.filter(ownPath).slice(0, 100) };
	}
	return null;
}

/** From the window to the page in a tab's frame. */
export function tellTab(frame: HTMLIFrameElement | undefined, message: Said<ToTab>): void {
	frame?.contentWindow?.postMessage({ bridge: BRIDGE, ...message }, location.origin);
}

/**
 * In a tab's page: hears the window. Only the window's own words count: sent by the parent,
 * from this app's address, in one of its shapes. Returns what stops the listening.
 */
export function hearWindow(on: (said: ToTab) => void): () => void {
	const heard = (event: MessageEvent) => {
		if (event.source !== window.parent || event.origin !== location.origin) return;
		const said = toTab(event.data);
		if (said) on(said);
	};
	window.addEventListener('message', heard);
	return () => window.removeEventListener('message', heard);
}
