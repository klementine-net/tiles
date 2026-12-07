<script lang="ts">
	import type { Snippet } from 'svelte';
	import X from 'phosphor-svelte/lib/X';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { useSidePanel } from '#lib/side-panel.svelte.js';

	/**
	 * The panel beside a tile, around what it shows (Comments, Info, History): a header as tall
	 * as the bar with its name and the × that closes it, then its body, which scrolls by itself,
	 * and, with `foot`, what stays at its foot whatever the body holds (the field for a new
	 * comment): a layer of its own that floats over the body's end, with no line between them;
	 * the body ends with as much room as the layer takes, so its last line scrolls clear of it.
	 * On a narrow window it covers the tile.
	 */
	let {
		title,
		closeLabel,
		onclose,
		foot,
		children
	}: {
		title: string;
		closeLabel: string;
		onclose: () => void;
		foot?: Snippet;
		children: Snippet;
	} = $props();

	const panel = useSidePanel();
	/** How tall the foot is right now (a field in it grows with what is typed). */
	let footHeight = $state(0);
</script>

<aside
	id="side-panel"
	class="panel"
	data-arrives={panel?.arrives || undefined}
	aria-labelledby="side-panel-title"
>
	<header class="head">
		<h2 id="side-panel-title">{title}</h2>
		<Button variant="quiet" size="icon-sm" aria-label={closeLabel} onclick={onclose}>
			<X aria-hidden="true" />
		</Button>
	</header>
	<div class="body" style:padding-bottom={foot ? `${footHeight + 28}px` : undefined}>
		{@render children()}
	</div>
	{#if foot}<div class="foot" bind:offsetHeight={footHeight}>{@render foot()}</div>{/if}
</aside>

<style>
	.panel {
		position: relative;
		display: flex;
		flex-direction: column;
		width: 20rem;
		flex: none;
		min-height: 0;
		border-left: 1px solid var(--cream-edge);
		background: var(--canvas-ground);
	}
	/* Opened with the pointer: in from its own side, as a page arrives (ViewChange). */
	.panel[data-arrives] {
		transition:
			opacity var(--dur-base) var(--ease-settle),
			translate var(--dur-base) var(--ease-settle);
		@starting-style {
			opacity: 0;
			translate: 8px 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.panel[data-arrives] {
			transition-property: opacity;
		}
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 60px;
		flex: none;
		padding: 0 14px 0 20px;
		border-bottom: 1px solid var(--cream-edge);
	}
	.head h2 {
		font-size: var(--text-tab);
		font-weight: 600;
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 20px;
	}
	/* Floats over the body's end: a layer, drawn as every floating thing is. */
	.foot {
		position: absolute;
		right: 12px;
		bottom: 12px;
		left: 12px;
		padding: 10px;
		border-radius: var(--radius-lg);
		background: var(--layer);
		box-shadow: var(--shadow-float);
	}
	/* A narrow window: the panel covers the tile, closed by its ×. */
	@media (max-width: 860px) {
		.panel {
			position: fixed;
			inset: 0;
			z-index: 30;
			width: auto;
			border-left: 0;
		}
	}
</style>
