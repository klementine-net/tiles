import { useSidePanel } from '#lib/side-panel.svelte.js';
import type { On } from './note.js';
import { useRoom } from './room.svelte.js';

/**
 * Choosing where a comment goes, on a kind's own surface (a board's canvas, a slide). The
 * kind's comment key asks for a comment as it always did (on what is picked, else on the whole
 * tile; the panel opens on its field), and from then on the surface takes one press that says
 * where instead: a thing, or a place (`put`). It stops by itself when that press came, when the
 * comment is sent, when the panel shows something else, with Escape, or with the key again.
 * Where the panel would cover the tile (a narrow window) it opens only once the press came.
 *
 * The kind draws what takes the press while `on` is true, and calls `put` with what was
 * pressed. `threads` is how many comments the tile has, so a sent one is noticed.
 */
export function usePlacing(threads: () => number) {
	const room = useRoom();
	const panel = useSidePanel();
	let on = $state(false);
	/** The panel was opened with the key and stands beside the surface while a place is chosen. */
	let beside = false;

	const openPanel = () => {
		if (panel?.view !== 'comments') panel?.show('comments');
	};

	// A comment was sent while choosing: it went where it was aimed, and there is nothing to choose.
	let before = -1;
	$effect(() => {
		const count = threads();
		if (on && before >= 0 && count > before) on = false;
		before = count;
	});
	// The panel was closed, or shows something else: no comment is being written.
	$effect(() => {
		if (on && beside && panel && panel.view !== 'comments') on = false;
	});
	// Escape stops choosing; whatever else it means where the focus is, it still means.
	$effect(() => {
		if (!on) return;
		const key = (event: KeyboardEvent) => {
			if (event.key === 'Escape') on = false;
		};
		window.addEventListener('keydown', key, true);
		return () => window.removeEventListener('keydown', key, true);
	});

	return {
		/** The surface takes the next press as where the comment goes. */
		get on() {
			return on;
		},
		/** The kind's comment key: asks for a comment and starts choosing; again: stops choosing. */
		key() {
			if (on) {
				on = false;
				return;
			}
			beside = !panel?.covers;
			if (beside) {
				room.ask();
				openPanel();
			}
			on = true;
		},
		/** The press came: the comment is on `target`. */
		put(target: On) {
			on = false;
			room.ask(target);
			openPanel();
		}
	};
}
