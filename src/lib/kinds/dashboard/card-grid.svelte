<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Where a dashboard's cards stand: three columns on a desk, fewer where it is narrow. Each
	 * card sits in a `.place` of its own with its width as `--span`; around the grid stands a
	 * container named `dashboard`.
	 */
	let { children }: { children: Snippet } = $props();
</script>

<div class="cards">{@render children()}</div>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 12px;
		max-width: 76rem;
		margin: 0 auto;
	}
	/* A card's place in the grid: what slides when the order changes. The card fills it. */
	.cards > :global(.place) {
		grid-column: span var(--span);
		display: grid;
		min-width: 0;
	}
	/* Two columns where three get tight: a card three wide takes both. */
	@container dashboard (width < 56rem) {
		.cards {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.cards > :global(.place) {
			grid-column: span min(var(--span), 2);
		}
	}
	/* A phone: one column, every card the full width. */
	@container dashboard (width < 36rem) {
		.cards {
			grid-template-columns: minmax(0, 1fr);
		}
		.cards > :global(.place) {
			grid-column: auto;
		}
	}
</style>
