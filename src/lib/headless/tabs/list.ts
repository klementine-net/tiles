/*
 * A row of tabs as plain data: which are open, in which order, and which one is in front.
 * Every change is a function from one state to the next; the caller keeps the state and
 * draws it. A tab is whatever the caller says it is, as long as it has an id.
 */

export type TabList<T extends { id: string } = { id: string }> = { tabs: T[]; active: string };

/** Another tab in front. An id that is not open changes nothing. */
export function activated<S extends TabList>(state: S, id: string): S {
	return state.tabs.some((t) => t.id === id) && state.active !== id
		? { ...state, active: id }
		: state;
}

/** The tab `by` places beside the one in front, going round at the ends. */
export function stepped<S extends TabList>(state: S, by: -1 | 1): S {
	const at = state.tabs.findIndex((t) => t.id === state.active);
	const next = state.tabs[(at + by + state.tabs.length) % state.tabs.length];
	return activated(state, next.id);
}

/** A tab moved to another place in the row (`index` counts the row without it). */
export function moved<S extends TabList>(state: S, id: string, index: number): S {
	const tab = state.tabs.find((t) => t.id === id);
	if (!tab) return state;
	const rest = state.tabs.filter((t) => t.id !== id);
	const at = Math.max(0, Math.min(rest.length, index));
	if (state.tabs[at]?.id === id) return state;
	rest.splice(at, 0, tab);
	return { ...state, tabs: rest };
}

/**
 * A tab moved one place towards the row's start (`-1`) or its end (`1`): what a key does
 * that a drag does with the pointer. At an end of the row it stays where it is.
 */
export function shifted<S extends TabList>(state: S, id: string, by: -1 | 1): S {
	const at = state.tabs.findIndex((t) => t.id === id);
	return at === -1 ? state : moved(state, id, at + by);
}
