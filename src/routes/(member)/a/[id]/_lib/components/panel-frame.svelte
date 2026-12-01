<script lang="ts">
	import type { Snippet } from 'svelte';
	import X from 'phosphor-svelte/lib/X';
	import { Button } from '#lib/registry/ui/button/index.js';

	/**
	 * The panel beside a tile, around what it shows (Info, History): a header as tall as the
	 * bar with its name and the × that closes it, then its body, which scrolls by itself. On a
	 * narrow window it covers the tile.
	 */
	let {
		title,
		closeLabel,
		onclose,
		children
	}: { title: string; closeLabel: string; onclose: () => void; children: Snippet } = $props();
</script>

<aside id="side-panel" class="panel" aria-labelledby="side-panel-title">
	<header class="head">
		<h2 id="side-panel-title">{title}</h2>
		<Button variant="quiet" size="icon-sm" aria-label={closeLabel} onclick={onclose}>
			<X aria-hidden="true" />
		</Button>
	</header>
	<div class="body">{@render children()}</div>
</aside>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		width: 20rem;
		flex: none;
		min-height: 0;
		border-left: 1px solid var(--cream-edge);
		background: var(--canvas-ground);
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
