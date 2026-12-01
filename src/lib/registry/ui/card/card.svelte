<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/*
	 * A card names three inks as variables, so its parts never need to know which card they are in:
	 *   --card-ink    title and time numeral
	 *   --card-ink2   the meta line („in 25 Min.“) and the sub line
	 *   --card-ink3   the quietest words
 *   --card-surface the card's own fill (for a part that has to cover what is under it, e.g. a
 *                  row's desktop actions over the when-words)
	 * The variants set them per family; a part reads them, so a variant change re-inks everything
	 * at once (colour only, quick 140ms).
	 */
	export const cardVariants = tv({
		base: [
			'relative grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg py-3 ps-card-pad pe-card-pad text-(--card-ink)',
			/* With a done circle at the end, the 44px hit area brings its own air: 8px to the edge. */
			'has-[>[data-slot=card-action]]:pe-2',
			'transition-[background-color,box-shadow,color] duration-(--dur-quick) ease-settle',
			/*
			 * Selected or current (the entry open beside the list, the one a keyboard picked): the
			 * accent's wash with its line, a tint and never height. Inks stay the card's.
			 */
			'[&[aria-current]:not([aria-current=false])]:bg-sky-surface [&[aria-current]:not([aria-current=false])]:shadow-[0_0_0_1px_var(--sky-edge)]',
			'data-selected:bg-sky-surface data-selected:shadow-[0_0_0_1px_var(--sky-edge)]'
		],
		variants: {
			variant: {
				/** Today, or any open entry: the plain card, flat, its fine line (shadow-line). */
				default: [
					'bg-card shadow-line [--card-surface:var(--surface)]',
					'[--card-ink:var(--cream-ink)] [--card-ink2:var(--cream-ink2)] [--card-ink3:var(--cream-ink3)]'
				],
				/** The accent's wash, its own ink, no line (the tint is its edge). A calm highlight. */
				sky: [
					'bg-sky-surface [--card-surface:var(--sky-surface)]',
					'[--card-ink:var(--sky-ink)] [--card-ink2:var(--sky-ink2)] [--card-ink3:var(--sky-ink2)]'
				],
				/**
				 * The warm wash: the title in the card's full ink, the meta in amber. Planner uses it for
				 * Überfällig; what it means is the app's wrapper's.
				 */
				amber: [
					'bg-amber-surface [--card-surface:var(--amber-surface)]',
					'[--card-ink:var(--cream-ink)] [--card-ink2:var(--amber-ink)] [--card-ink3:var(--amber-ink)]'
				],
				/**
				 * Still the plain card, everything one step quieter (Planner: Erledigt). Never struck
				 * through.
				 */
				quiet: [
					'bg-card shadow-line [--card-surface:var(--surface)]',
					'[--card-ink:var(--cream-ink2)] [--card-ink2:var(--cream-ink3)] [--card-ink3:var(--cream-ink3)]'
				],
				/**
				 * Papierkorb: the flat recess (cream-recess, never the deep well), no line, quieter ink.
				 * The same recess a card is swiped into, so a trashed entry looks like where it went.
				 */
				sunk: [
					'bg-cream-recess [--card-surface:var(--cream-recess)]',
					'[--card-ink:var(--cream-ink2)] [--card-ink2:var(--cream-ink3)] [--card-ink3:var(--cream-ink3)]'
				],
				/**
				 * Jetzt: the charcoal block, one per view, dark in both themes, flat with its fine line.
				 * Focus takes the accent.
				 */
				charcoal: [
					'bg-charcoal-surface [--card-surface:var(--charcoal-surface)] shadow-line',
					'[--card-ink:var(--charcoal-ink)] [--card-ink2:var(--charcoal-ink2)] [--card-ink3:var(--charcoal-ink2)]',
					'[--focus-ring:var(--charcoal-accent)]'
				]
			}
		},
		defaultVariants: { variant: 'default' }
	});

	export type CardVariant = VariantProps<typeof cardVariants>['variant'];
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * Card: one list entry. A two-column grid: CardContent (meta, title, sub) and an optional
	 * CardAction at the end for the done circle. A plain task is just its words; a reminder leads
	 * with its time numeral.
	 *
	 * A card is one of many (a list entry), so it is flat: the surface and its fine line, never a
	 * shadow. Selected or current (`aria-current`, `data-selected`): the accent's wash.
	 *
	 * Variants: `default` (the surface), `sky` (the accent's wash, a calm highlight), `amber` (the
	 * warm wash; Planner: overdue), `quiet` (quieter ink, never struck through; Planner: Erledigt),
	 * `sunk` (the recess, e.g. a trashed entry), `charcoal` (the dark block; Planner: „Jetzt“). Variants are named after colour families
	 * and weights, like Badge's; what a colour means belongs in the app's wrapper. The Checkbox and
	 * Badge inside take the card as their `surface`: sky → `surface="sky"`, charcoal →
	 * `surface="charcoal"`; amber keeps the default surface (its title keeps the cream ink).
	 * Overdue is amber, never sky (the accent's wash) and never red.
	 *
	 * To make it swipeable, put it in a CardSwipe. When it leaves a list, call `focusNextCard`
	 * first if it may hold focus.
	 *
	 * A card that is one control (a thing in a grid that opens on press) renders as the element
	 * that does the job through `child`: a `<button>` or `<a>` with the card's props spread on it,
	 * so the card's look and the control's semantics are one element, not a button wrapping a card.
	 *
	 * @example
	 * <Card variant="amber">
	 *   <CardContent>
	 *     <CardMeta><CardTime>17:00</CardTime><Badge variant="signal">Gestern</Badge></CardMeta>
	 *     <CardTitle id="t-pfand">Pfand wegbringen</CardTitle>
	 *   </CardContent>
	 *   <CardAction><Checkbox aria-labelledby="t-pfand" /></CardAction>
	 * </Card>
	 *
	 * <Card>
	 *   {#snippet child({ props })}
	 *     <button type="button" {...props} onclick={open}>…</button>
	 *   {/snippet}
	 * </Card>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		child,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> & {
		variant?: CardVariant;
		/** Renders the card as your own element (a button, a link) with these props spread on it. */
		child?: Snippet<[{ props: Record<string, unknown> }]>;
	} = $props();

	const cardProps = $derived({
		'data-slot': 'card',
		'data-variant': variant,
		class: cn(cardVariants({ variant }), className),
		...restProps
	});
</script>

{#if child}
	{@render child({ props: cardProps })}
{:else}
	<div bind:this={ref} {...cardProps}>
		{@render children?.()}
	</div>
{/if}
