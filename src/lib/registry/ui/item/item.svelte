<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/*
	 * A row is one of many, so it is flat: state is a tint, never height. It names three tones as
	 * variables, so its parts never need to know which variant it is:
	 *   --item-hover    the tint under the pointer and while pressed (interactive rows only)
	 *   --item-current  the tint of the selected or current row (`aria-current`, `data-selected`)
	 *   --item-tile     the recessed tile behind an ItemMedia `icon`
	 */
	export const itemVariants = tv({
		base: [
			'group/item relative flex w-full min-w-0 flex-wrap items-center text-start text-cream-ink',
			'transition-[background-color] duration-(--dur-quick) ease-settle',
			/* Rendered as a link, button or label (through `child`): it answers the pointer. */
			'[&:is(a,button,label)]:cursor-pointer [&:is(a,button,label)]:hover:bg-(--item-hover) [&:is(a,button,label)]:active:bg-(--item-hover) [&:is(a,button,label)]:active:duration-(--dur-press)',
			'data-disabled:cursor-not-allowed data-disabled:hover:bg-transparent data-disabled:active:bg-transparent',
			/* Selected or current: the soft tint, which the pointer then keeps (no second step). */
			'[&[aria-current]:not([aria-current=false])]:bg-(--item-current) [&[aria-current]:not([aria-current=false])]:[--item-hover:var(--item-current)]',
			'data-selected:bg-(--item-current) data-selected:[--item-hover:var(--item-current)]'
		],
		variants: {
			variant: {
				/** No fill: rows inside a card or a sheet (settings, account actions). */
				default: 'rounded-md [--item-hover:var(--cream-strong)] [--item-current:var(--cream-strong)] [--item-tile:var(--cream-strong)]',
				/** On the page: the card, flat with its fine line. */
				card: [
					'rounded-lg bg-card shadow-line',
					'[--item-hover:color-mix(in_oklab,var(--surface),var(--cream-strong)_60%)] [--item-current:var(--sky-surface)] [--item-tile:var(--cream-strong)]',
					'data-disabled:hover:bg-card data-disabled:active:bg-card'
				],
				/** The cream recess: a row set into a card. */
				sunk: [
					'rounded-md bg-cream-recess [--item-hover:var(--cream-strong)] [--item-current:var(--cream-strong)] [--item-tile:var(--cream-strong)]',
					'data-disabled:hover:bg-cream-strong data-disabled:active:bg-cream-strong'
				]
			},
			size: {
				/** 64px: a title and a description line. */
				default: 'min-h-16 gap-4 px-3 py-2.5',
				/** 56px: one line, an action row („Papierkorb“, „Abmelden“). */
				sm: 'min-h-14 gap-3 px-3 py-2',
				/**
				 * 32px, tight: a row in a long list (an inbox, a session list), body type, a small
				 * leading marker. No gaps between rows; separation by alignment. 44px on a coarse
				 * pointer; at the fine density 28px (its 3px step would make it 24).
				 */
				compact: 'min-h-8 gap-2.5 rounded-[calc(var(--spacing)*2)] px-2.5 py-1 fine:min-h-9.5 pointer-coarse:min-h-11'
			}
		},
		compoundVariants: [
			/* A card's text sits at the card padding, as Card's does. */
			{ variant: 'card', size: 'default', class: 'px-card-pad py-3' },
			{ variant: 'card', size: 'sm', class: 'px-card-pad' }
		],
		defaultVariants: { variant: 'default', size: 'default' }
	});

	export type ItemVariant = VariantProps<typeof itemVariants>['variant'];
	export type ItemSize = VariantProps<typeof itemVariants>['size'];
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { inItemGroup } from './context.js';

	/**
	 * Item: the generic row. ItemMedia (a glyph, a tile, a picture, an Avatar), ItemContent
	 * (ItemTitle over ItemDescription), ItemActions at the end (a Switch, a count and a caret, a
	 * Button); ItemHeader / ItemFooter span the full width above or below.
	 *
	 * Variants: `default` (no fill: rows inside a card or sheet), `card` (the card on the page,
	 * its fine line), `sunk` (the cream recess). Sizes `default` (64px) and `sm` (56px) for short
	 * explanatory lists, `compact` (32px, tight) for long ones. Rows are kept apart by alignment
	 * and space, never by hairlines between them. The selected or current row (`aria-current`,
	 * `data-selected`) takes the soft tint (the card variant: the accent's wash).
	 *
	 * Interactive rows render as the element that does the job, through `child`: a `<button>`
	 * or `<a>` for an action row, a `<label>` around a Switch or Checkbox for a settings row (the
	 * whole row toggles it). They take the soft tint under the pointer and while pressed. For a
	 * default row inside a card, pull it into the card's padding (`-mx-3`) so its words line up
	 * with the card's and the tint reaches the edge. `data-disabled` dims it and stops the tint.
	 *
	 * @example
	 * <Item size="sm">
	 *   {#snippet child({ props })}
	 *     <button type="button" {...props} onclick={openTrash}>
	 *       <ItemMedia><Trash /></ItemMedia>
	 *       <ItemContent><ItemTitle>Papierkorb</ItemTitle></ItemContent>
	 *       <ItemActions>3<CaretRight /></ItemActions>
	 *     </button>
	 *   {/snippet}
	 * </Item>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		size = 'default',
		child,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> & {
		variant?: ItemVariant;
		size?: ItemSize;
		/** Render the row as another element (a, button, label): spread `props` onto it. */
		child?: Snippet<[{ props: Record<string, unknown> }]>;
	} = $props();

	const listed = inItemGroup();

	const rowProps = $derived({
		'data-slot': 'item',
		'data-variant': variant,
		'data-size': size,
		class: cn(itemVariants({ variant, size }), className),
		...restProps
	});
</script>

{#if child}
	{#if listed}
		<!-- In a list, the row's own element keeps its role (a link stays a link); a plain wrapper is the listitem. -->
		<div role="listitem" data-slot="item-listitem" class="min-w-0">{@render child({ props: rowProps })}</div>
	{:else}
		{@render child({ props: rowProps })}
	{/if}
{:else}
	<div bind:this={ref} role={listed ? 'listitem' : undefined} {...rowProps}>
		{@render children?.()}
	</div>
{/if}
