<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import IconContext from 'phosphor-svelte/lib/IconContext';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { getCardSwipe, ZONE_RANK, ZONE_SIDE, type CardSwipeZone } from './context.js';

	/**
	 * CardSwipeUnder: what the card reveals for one zone, and the switch that turns that zone on.
	 * Its children are the label (an icon and a word, „Erledigt“); its `class` gives the zone its
	 * surface and ink (`bg-butter-strong text-butter-ink`). Right-side labels sit at the start,
	 * the left zone's at the end; put the icon on the outer side.
	 *
	 * It draws the label twice, like the Tabs key: a quiet copy on the ground that fades in with
	 * the distance (only for the first zone on a side), and the zone's own copy, clipped to a
	 * circle around the label. When the zone arms, the circle grows over the whole card (base
	 * 220ms, settle), Phosphor icons switch to their fill weight, and the label scales up from
	 * 86%; so colour, icon and size change in one move. Disarming withdraws it in quick 140ms.
	 * A far zone floods over the near one. Hidden from assistive tech (the root announces).
	 *
	 * @example
	 * <CardSwipeUnder zone="far-right" class="bg-butter-strong text-butter-ink"><Check />Erledigt</CardSwipeUnder>
	 */
	let {
		ref = $bindable(null),
		class: className,
		zone,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> & {
		zone: CardSwipeZone;
	} = $props();

	const swipe = getCardSwipe('CardSwipeUnder');
	let flood: HTMLElement | null = $state(null);
	let labelWidth = $state(0);

	$effect(() => {
		if (flood) return swipe.registerZone(zone, flood);
	});

	const side = $derived(ZONE_SIDE[zone]);
	const lead = $derived(swipe.lead(side) === zone);
	/* Three states, mutually exclusive: the card is not displaced toward this side · it is, and this
	 * zone is not (yet) armed · this zone or a farther one on the same side is armed. */
	const layerState = $derived.by(() => {
		if (swipe.direction !== side) return 'hidden';
		const armed = swipe.zone;
		if (armed && ZONE_SIDE[armed] === side && ZONE_RANK[armed] >= ZONE_RANK[zone]) return 'armed';
		return 'approaching';
	});
</script>

<div
	bind:this={ref}
	data-slot="card-swipe-under"
	data-zone={zone}
	data-side={side}
	data-state={layerState}
	aria-hidden="true"
	class="under pointer-events-none absolute inset-0 rounded-[inherit]"
	style:z-index={ZONE_RANK[zone]}
	style:--label-w="{labelWidth}px"
>
	{#if lead}
		<div class="row ghost text-cream-ink-2">
			<span class="label text-tab">{@render children?.()}</span>
		</div>
	{/if}
	<div bind:this={flood} class={cn('row flood', className)} {...restProps}>
		<IconContext values={{ weight: 'fill' }}>
			<span class="label text-tab" data-label bind:offsetWidth={labelWidth}>{@render children?.()}</span>
		</IconContext>
	</div>
</div>

<style>
	.under {
		opacity: 0;
	}
	.under:not([data-state='hidden']) {
		opacity: 1;
	}

	.row {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		padding-inline: calc(var(--spacing, 4px) * 5);
		border-radius: inherit;
	}
	.under[data-side='left'] .row {
		justify-content: flex-end;
	}

	.label {
		display: inline-flex;
		align-items: center;
		gap: calc(var(--spacing, 4px) * 2);
		white-space: nowrap;
		scale: 0.86;
		/* Out: back down quickly, no flourish. */
		transition: scale var(--dur-quick) var(--ease-exit);
	}
	.label :global(svg) {
		width: calc(var(--spacing, 4px) * 5);
		height: calc(var(--spacing, 4px) * 5);
		flex-shrink: 0;
	}
	/* Armed: the label locks at full size with one small overshoot, the click of a detent. */
	.under[data-state='armed'] .label {
		scale: 1;
		transition: scale var(--dur-base) var(--ease-detent);
	}

	/* The quiet copy on the ground: it appears as the card uncovers it, in step with the finger. */
	.ghost {
		opacity: var(--swipe-progress, 0);
	}

	/* The zone's own copy, clipped to a circle centred on the label. */
	.flood {
		--cx: calc(var(--spacing, 4px) * 5 + var(--label-w) / 2);
		clip-path: circle(0% at var(--cx) 50%);
		transition: clip-path var(--dur-quick) var(--ease-exit);
	}
	.under[data-side='left'] .flood {
		--cx: calc(100% - var(--spacing, 4px) * 5 - var(--label-w) / 2);
	}
	.under[data-state='armed'] .flood {
		clip-path: circle(150% at var(--cx) 50%);
		transition: clip-path var(--dur-base) var(--ease-settle);
	}

	/* Reduced motion: no growing circle, no scaling. The zone's colour cross-fades in. */
	@media (prefers-reduced-motion: reduce) {
		.label,
		.under[data-state='armed'] .label {
			scale: 1;
			transition: none;
		}
		.flood,
		.under[data-state='armed'] .flood {
			clip-path: none;
			opacity: 0;
			transition: opacity var(--dur-quick) var(--ease-settle);
		}
		.under[data-state='armed'] .flood {
			opacity: 1;
		}
	}
</style>
