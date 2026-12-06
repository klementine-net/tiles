<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import ChartBar from 'phosphor-svelte/lib/ChartBar';
	import Printer from 'phosphor-svelte/lib/Printer';
	import Table from 'phosphor-svelte/lib/Table';
	import { formatValue } from '#lib/charts/scale.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import type { SharedViewProps } from '../shared-views.js';
	import CardFigure from './card-figure.svelte';
	import CardFrame from './card-frame.svelte';
	import CardGrid from './card-grid.svelte';
	import { cardName } from './labels.js';
	import type { SharedCard } from './shared.js';

	/** A dashboard's copy: its cards with the numbers they showed when it was shared. */
	let { records, offer }: SharedViewProps = $props();

	const locale = getLocale();
	const cards = untrack(() => records).map(({ id, json }) => ({
		id,
		...(JSON.parse(json) as SharedCard)
	}));
	onMount(() =>
		offer?.([
			{ id: 'pdf', label: m.slides_download_pdf(), icon: Printer, run: () => window.print() }
		])
	);

	/** The cards whose numbers show as a table instead of the chart. */
	let asTable = $state<Record<string, boolean>>({});
	const charted = (card: SharedCard) =>
		(card.kind === 'line' || card.kind === 'bar' || card.kind === 'stat') &&
		(card.rows?.length ?? 0) > 1;
	const words = (card: SharedCard & { id: string }) =>
		!asTable[card.id]
			? m.dash_show_table()
			: card.kind === 'stat'
				? m.dash_show_number()
				: m.dash_show_chart();
</script>

<div class="dashboard">
	<CardGrid>
		{#each cards as card (card.id)}
			{@const title = card.title || cardName(card.kind)}
			<div class="place" style:--span={card.width}>
				<CardFrame kind={card.kind} {title}>
					{#if card.kind !== 'text' && !card.rows}
						<!-- failed: its numbers could not be read when the copy was made -->
						<p class="unread">{m.shared_card_unread()}</p>
					{:else}
						<CardFigure
							kind={card.kind}
							{title}
							text={card.text}
							table={card.rows}
							asTable={asTable[card.id]}
							empty={m.shared_card_empty()}
						/>
					{/if}
					{#if card.cut && card.rows}
						<p class="cut">
							{m.shared_card_cut({
								shown: formatValue(card.rows.length - 1, locale),
								total: formatValue(card.rows.length - 1 + card.cut, locale)
							})}
						</p>
					{/if}
					{#if charted(card)}
						<!-- under the figure, on a row of its own: never beside the title -->
						<Button
							variant="quiet"
							size="xs"
							class="mt-3 -ml-2 self-start"
							aria-label="{words(card)}: {title}"
							onclick={() => (asTable[card.id] = !asTable[card.id])}
						>
							{#if asTable[card.id]}<ChartBar aria-hidden="true" />{:else}<Table
									aria-hidden="true"
								/>{/if}{words(card)}
						</Button>
					{/if}
				</CardFrame>
			</div>
		{/each}
	</CardGrid>
</div>

<style>
	.dashboard {
		container: dashboard / inline-size;
		padding: 16px 0 48px;
	}
	.unread {
		margin: 0;
		color: var(--cream-ink2);
		font-size: var(--text-label);
	}
	@media print {
		/* A card is not cut in two by the edge of the paper. */
		.dashboard :global(.place) {
			break-inside: avoid;
		}
		.dashboard :global(button) {
			display: none;
		}
	}
</style>
