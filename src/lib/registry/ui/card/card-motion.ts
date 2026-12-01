import { motionMs } from '#lib/utils.js';
import { prefersReducedMotion } from 'svelte/motion';
import { flip, type AnimationConfig } from 'svelte/animate';
import { cubicIn, cubicOut, quintOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

// Durations come from the motion tokens on the node itself, so a slowed subtree („Zeitlupe“)
// and reduced motion (which shortens the tokens) reach the JS-driven motion too.

/**
 * cardLeave: an entry leaving the list fades and settles to 97%, base 220ms on the exit easing.
 * After a swipe the card itself is already gone; what fades is the coloured under-layer that
 * said where it went. After a tick it is the quiet card. Reduced motion fades only.
 *
 * Pair it with `animate:cardReflow` on the same keyed element: Svelte takes the leaving entry out
 * of the flow at once, so the cards below start closing the gap while it fades.
 *
 * @example
 * {#each entries as e (e.id)}
 *   <li animate:cardReflow in:cardEnter out:cardLeave><CardSwipe …>…</CardSwipe></li>
 * {/each}
 */
export function cardLeave(node: Element): TransitionConfig {
	const to = prefersReducedMotion.current ? 1 : 0.97;
	return {
		duration: motionMs(node, '--dur-base'),
		easing: cubicIn,
		css: (t, u) => `opacity:${t};scale:${1 - (1 - to) * u}`
	};
}

/** cardEnter: an entry arrives rising 8px and fading in, base 220ms on settle. Reduced: fades. */
export function cardEnter(node: Element): TransitionConfig {
	const dy = prefersReducedMotion.current ? 0 : 8;
	return {
		duration: motionMs(node, '--dur-base'),
		easing: cubicOut,
		css: (t, u) => `opacity:${t};translate:0 ${u * dy}px`
	};
}

/**
 * cardReflow: the entries around a removed or added one move into place (FLIP, transforms only),
 * calm 320ms on settle. Reduced motion jumps.
 */
export function cardReflow(node: Element, fromTo: { from: DOMRect; to: DOMRect }): AnimationConfig {
	return flip(node, fromTo, { duration: prefersReducedMotion.current ? 0 : motionMs(node, '--dur-calm'), easing: quintOut });
}
