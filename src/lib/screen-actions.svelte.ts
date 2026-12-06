import { getContext, setContext, untrack } from 'svelte';
import type { ScreenAction } from './screen-actions.ts';

/**
 * What one part of the open screen offers: the thing's name (⌘K's heading for it) and its
 * actions, both read when ⌘K lists them, so they follow what the part shows right now.
 * `order` is its place in ⌘K's list (a tile: its kind's own keys 0, the panel's keys 1, its
 * menu 2).
 */
export type Offer = {
	order?: number;
	heading: () => string;
	actions: () => ScreenAction[];
};

/**
 * The actions of the screen that is open, for Quick find (⌘K): the keys in the screen's bar
 * and its menu offer here what they do, for as long as they are on the screen, so ⌘K lists
 * exactly what the bar shows. The window provides one (app-window.svelte).
 *
 * @example
 * // a part of a screen's bar, during its init
 * offerActions({
 *   heading: () => project.name,
 *   actions: () => [{ id: 'rename', label: m.project_rename(), icon: PencilSimple, run: rename }]
 * });
 */
export class ScreenActions {
	#offers = $state.raw<Offer[]>([]);
	/**
	 * ⌘K is open. Whoever needs data only to say its actions (the projects to move to, whether
	 * the tile is pinned) reads it while this holds.
	 */
	asked = $state(false);

	/** What is offered now, in the bar's order. */
	get list(): ScreenAction[] {
		return this.#sorted().flatMap((offer) => offer.actions());
	}

	/** The name of the thing the actions are for; undefined when the screen offers none. */
	get heading(): string | undefined {
		for (const offer of this.#sorted()) {
			if (offer.actions().length > 0) return offer.heading() || undefined;
		}
		return undefined;
	}

	#sorted() {
		// Stable: offers of the same place keep the order they came in (the bar's own).
		return [...this.#offers].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
	}

	/** Adds an offer; returns the function that takes it back. Safe inside an `$effect`. */
	add(offer: Offer): () => void {
		untrack(() => (this.#offers = [...this.#offers, offer]));
		return () => untrack(() => (this.#offers = this.#offers.filter((o) => o !== offer)));
	}
}

const KEY = Symbol('tiles.screen-actions');

export const provideScreenActions = () => setContext(KEY, new ScreenActions());
/** The window's list; undefined outside the app's window (a story, a test). */
export const useScreenActions = () => getContext<ScreenActions | undefined>(KEY);

/**
 * Offers actions for the calling component's lifetime (call during init). The offer is read
 * whenever ⌘K lists it, so its functions may read state; it is added once.
 */
export function offerActions(offer: Offer): ScreenActions | undefined {
	const registry = useScreenActions();
	if (registry) $effect(() => registry.add(offer));
	return registry;
}
