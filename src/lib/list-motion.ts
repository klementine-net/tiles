import { prefersReducedMotion } from 'svelte/motion';
import { cubicOut, quintOut } from 'svelte/easing';
import type { AnimationConfig } from 'svelte/animate';
import type { TransitionConfig } from 'svelte/transition';
import { cardEnter } from '#lib/registry/ui/card/card-motion.js';
import { motionMs } from '#lib/utils.js';

/*
 * A list that other people and agents change while someone looks at it: what arrives rises into
 * its place, what leaves fades, and what stands around it slides to where it belongs now, so the
 * eye can follow a change nobody here made. On an element in a keyed `{#each}`:
 *
 *   {#each tiles as tile (tile.id)}
 *     <div animate:glide in:arrive out:leave>…</div>
 *   {/each}
 *
 * While the keyboard is in use everything is at its place at once: what a key does is never
 * animated (focus-modality.ts keeps `data-modality`). Reduced motion: no travel, only the fade.
 */

const fromKeyboard = () => document.documentElement.dataset.modality === 'keyboard';
const AT_ONCE = { duration: 0 };

export const arrive = (node: Element): TransitionConfig =>
	fromKeyboard() ? AT_ONCE : cardEnter(node);

/**
 * Out of the way fast: its neighbour is already on its way into the same place, so it is gone in
 * the first half of that. (The design system's `cardLeave` starts slowly, for a card swiped away.)
 */
export function leave(node: Element): TransitionConfig {
	if (fromKeyboard()) return AT_ONCE;
	const less = prefersReducedMotion.current ? 0 : 0.03;
	return {
		duration: motionMs(node, '--dur-quick'),
		easing: cubicOut,
		css: (t, u) => `opacity:${t};scale:${1 - less * u}`
	};
}

/**
 * To its new place by moving alone. The design system's `cardReflow` also scales from the old
 * size to the new one, which stretches the words of a card that changed its width.
 */
export function glide(
	node: Element,
	{ from, to }: { from: DOMRect; to: DOMRect }
): AnimationConfig {
	if (fromKeyboard() || prefersReducedMotion.current) return AT_ONCE;
	const x = from.left - to.left;
	const y = from.top - to.top;
	return {
		duration: motionMs(node, '--dur-base'),
		easing: quintOut,
		css: (_t, u) => `transform:translate(${u * x}px, ${u * y}px)`
	};
}

/**
 * A figure that became another one on the same spot, in a `{#key}`: it comes out of a short blur,
 * so a number that changed by itself is noticed. Never on the first one.
 */
export function renew(node: Element): TransitionConfig {
	const blur = prefersReducedMotion.current ? 0 : 4;
	return {
		duration: motionMs(node, '--dur-base'),
		easing: cubicOut,
		css: (t, u) => `opacity:${t};filter:blur(${u * blur}px)`
	};
}
