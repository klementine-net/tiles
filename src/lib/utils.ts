import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
import { createTV } from 'tailwind-variants';
import { prefersReducedMotion } from 'svelte/motion';

/**
 * The system's font sizes live in the `text-*` namespace alongside text colours,
 * so tailwind-merge has to be told which is which. Without this it reads
 * `text-numeral` as a colour and drops it in favour of the `text-sky-ink` beside it:
 * the class is emitted, just never applied.
 *
 * Keep this list in step with the --text-* tokens in lib/klementine/theme.css.
 */
const FONT_SIZES = [
	'numeral-hero',
	'numeral-large',
	'numeral',
	'display',
	'headline',
	'title',
	'body',
	'tab',
	'label',
	'caption'
] as const;

/** Same problem for shadows: `shadow-key` must not be mistaken for a shadow colour. */
const SHADOWS = ['line', 'key', 'well', 'float', 'sheet', 'sheet-down', 'sheet-end', 'sheet-start'] as const;

const TW_MERGE_CONFIG = {
	extend: {
		classGroups: {
			'font-size': [{ text: [...FONT_SIZES] }],
			shadow: [{ shadow: [...SHADOWS] }],
			// the theme's veil blur (--blur-veil): without this a consumer's backdrop-blur-none would not replace it
			'backdrop-blur': [{ 'backdrop-blur': ['veil'] }]
		}
	}
};

const twMerge = extendTailwindMerge(TW_MERGE_CONFIG);

/** Merge class names, letting later Tailwind classes win (the consumer's `class` last). */
export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

/**
 * Always build variants with this `tv`, never the bare one from tailwind-variants:
 * `tv()` merges internally, and the stock config makes the same font-size mistake
 * described above before `cn` ever sees the result.
 */
export const tv = createTV({ twMergeConfig: TW_MERGE_CONFIG });

/* ------------------------------------------------------------------
 * Type helpers the shadcn-svelte components expect from this module.
 * They live here rather than in a second file because that is the import
 * path those components are generated with.
 * ------------------------------------------------------------------ */

export type WithElementRef<T, U extends HTMLElement = HTMLElement> = T & { ref?: U | null };

export type WithoutChild<T> = T extends { child?: unknown } ? Omit<T, 'child'> : T;

export type WithoutChildren<T> = T extends { children?: unknown } ? Omit<T, 'children'> : T;

export type WithoutChildrenOrChild<T> = WithoutChildren<WithoutChild<T>>;

/**
 * A motion token's value in milliseconds, read on `node`, so a slowed subtree („Zeitlupe“) and
 * reduced motion (which shortens the tokens) reach JS-driven motion too.
 *
 * Takes both units: the production CSS minifier rewrites `5000ms` as `5s` and `220ms` as `.22s`,
 * so a bare `parseFloat` reads 5 and 0.22 in a build while reading 5000 and 220 in dev.
 * Returns `fallback` when the token is missing or `node` is null.
 *
 * @example
 * const duration = motionMs(node, '--dur-base'); // 220, or 2200 inside a slowed subtree
 */
export function motionMs(node: Element | null | undefined, name: `--${string}`, fallback = 0): number {
	if (!node) return fallback;
	const raw = getComputedStyle(node).getPropertyValue(name).trim();
	const n = parseFloat(raw);
	if (!Number.isFinite(n)) return fallback;
	return raw.endsWith('ms') ? n : raw.endsWith('s') ? n * 1000 : n;
}

/**
 * The CSS value of an easing token (`--ease-*`) on `node`, for Web Animations (`animate()` cannot
 * take `var()`). Read on the node, so a re-themed subtree is followed. Returns `fallback` when the
 * token is missing or `node` is null.
 *
 * @example
 * node.animate(frames, { duration: motionMs(node, '--dur-calm'), easing: motionEase(node, '--ease-settle') });
 */
export function motionEase(node: Element | null | undefined, name: `--${string}`, fallback = 'ease'): string {
	if (!node) return fallback;
	return getComputedStyle(node).getPropertyValue(name).trim() || fallback;
}

/**
 * The scroll behaviour to use: a requested `'smooth'` becomes `'auto'` under reduced motion;
 * `'auto'` and `'instant'` pass through unchanged.
 *
 * @example
 * el.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' });
 */
export function scrollBehavior(wanted: ScrollBehavior = 'smooth'): ScrollBehavior {
	return wanted === 'smooth' && prefersReducedMotion.current ? 'auto' : wanted;
}
