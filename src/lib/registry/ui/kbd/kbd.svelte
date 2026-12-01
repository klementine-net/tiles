<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/*
	 * The cap is flat (caps come in rows: „⌘ K“), drawn from three variables (--kbd-bg, --kbd-ink,
	 * --kbd-line) that the variants set, so a parent may still re-tint every cap inside it.
	 */
	export const kbdVariants = tv({
		base: [
			'inline-grid h-5.5 min-w-5.5 place-items-center rounded-xs px-1.5 font-sans text-caption font-semibold',
			'bg-(--kbd-bg) text-(--kbd-ink) shadow-[inset_0_0_0_1px_var(--kbd-line)]',
			/* Forced colours drop the fill and the shadow: an outline keeps the cap a cap. */
			'forced-colors:outline forced-colors:-outline-offset-1'
		],
		variants: {
			variant: {
				/** A soft tint (default): on a card or the page. */
				tint: '',
				/** A fine line and no fill: on a tint or a well itself (a choice card, a menu row), where a tint would vanish. */
				outline: ''
			},
			/** The block it sits on: the page or a card (default), sky, butter or charcoal. */
			surface: {
				default: '',
				sky: '',
				butter: '',
				charcoal: ''
			}
		},
		compoundVariants: [
			{
				variant: 'tint',
				surface: 'default',
				class: '[--kbd-bg:var(--cream-strong)] [--kbd-ink:var(--cream-ink2)] [--kbd-line:transparent]'
			},
			{
				variant: 'tint',
				surface: 'sky',
				class: '[--kbd-bg:var(--sky-strong)] [--kbd-ink:var(--sky-ink2)] [--kbd-line:transparent]'
			},
			{
				variant: 'tint',
				surface: 'butter',
				class: '[--kbd-bg:var(--butter-strong)] [--kbd-ink:var(--butter-ink2)] [--kbd-line:transparent]'
			},
			/* A wash of the charcoal ink in its full ink: ink 2 on the wash is under 4.5:1. */
			{
				variant: 'tint',
				surface: 'charcoal',
				class:
					'[--kbd-bg:color-mix(in_oklab,var(--charcoal-ink)_12%,transparent)] [--kbd-ink:var(--charcoal-ink)] [--kbd-line:transparent]'
			},
			{
				variant: 'outline',
				surface: 'default',
				class: '[--kbd-bg:transparent] [--kbd-ink:var(--cream-ink2)] [--kbd-line:var(--line-strong)]'
			},
			{
				variant: 'outline',
				surface: 'sky',
				class: '[--kbd-bg:transparent] [--kbd-ink:var(--sky-ink2)] [--kbd-line:var(--sky-ink2)]'
			},
			{
				variant: 'outline',
				surface: 'butter',
				class: '[--kbd-bg:transparent] [--kbd-ink:var(--butter-ink2)] [--kbd-line:var(--butter-ink2)]'
			},
			{
				variant: 'outline',
				surface: 'charcoal',
				class: '[--kbd-bg:transparent] [--kbd-ink:var(--charcoal-ink)] [--kbd-line:var(--charcoal-ink2)]'
			}
		],
		defaultVariants: { variant: 'tint', surface: 'default' }
	});

	export type KbdVariant = VariantProps<typeof kbdVariants>['variant'];
	export type KbdSurface = VariantProps<typeof kbdVariants>['surface'];
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * Kbd: a key to press, shown as a small flat cap (caption type). For
	 * keyboard hints on a desktop („C“ beside the composer). Hints are extra: say the shortcut in
	 * `aria-keyshortcuts` on the control, and hide a purely visual hint from screen readers.
	 *
	 * Two props, one question each:
	 * - `variant`: `tint` (default; a soft tint, on a card or the page) or `outline` (a fine line,
	 *   for a cap that sits on a tint or a well itself, e.g. a choice card, where a tint on a tint
	 *   would vanish);
	 * - `surface`: the block it sits on, `default` (page, card), `sky`, `butter` or
	 *   `charcoal`; it re-tints both looks for that block (light on dark inside charcoal).
	 *
	 * @example
	 * <Kbd aria-hidden="true">C</Kbd>
	 * <Kbd variant="outline" aria-hidden="true">1</Kbd>
	 * <Kbd surface="charcoal" aria-hidden="true">Esc</Kbd>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'tint',
		surface = 'default',
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLElement>, HTMLElement> & {
		/** `tint` (default) or `outline`, for a cap on a tint or a well. */
		variant?: KbdVariant;
		/** The block it sits on: `default`, `sky`, `butter` or `charcoal`. */
		surface?: KbdSurface;
	} = $props();
</script>

<kbd
	bind:this={ref}
	data-slot="kbd"
	data-variant={variant}
	data-surface={surface}
	class={cn(kbdVariants({ variant, surface }), className)}
	{...restProps}
>
	{@render children?.()}
</kbd>
