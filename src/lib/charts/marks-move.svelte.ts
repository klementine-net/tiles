import { untrack } from 'svelte';

/**
 * Whether a chart's marks glide to where they belong now. They do when its numbers changed (the
 * sheet it follows was written in), so the eye sees which bar moved and which way. They do not
 * when its room changed: in a window being resized the bars would trail behind. Read it as
 * `data-moves` on the svg; the transition is the chart's own CSS. Where the browser cannot move
 * a path (WebKit), the marks are at their place at once.
 */
export function marksMove(numbers: () => unknown, room: () => unknown) {
	let moves = $state(false);
	let seen: string | undefined;
	$effect.pre(() => {
		room();
		untrack(() => (moves = false));
	});
	$effect.pre(() => {
		const now = JSON.stringify(numbers());
		if (seen !== undefined && seen !== now) moves = true;
		seen = now;
	});
	return {
		get current() {
			return moves;
		}
	};
}
