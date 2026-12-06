<script lang="ts">
	import { usePlace } from '../place.svelte.js';
	import { TileActions, TileContext, TileRename } from './tile-menu/index.js';

	/**
	 * The tile's name in its bar: a right-click on it opens the tile menu, a double click renames
	 * it, and Quick find (⌘K) lists the menu's actions while the tile is open.
	 */
	let { title }: { title: string } = $props();

	const place = usePlace();
	let name = $state<HTMLElement | null>(null);
	const tile = new TileActions(() => place.filed ?? { id: '', title }, { offered: true });
</script>

<TileContext {tile}>
	{#snippet children(props)}
		<span {...props} bind:this={name} class="tile-name" ondblclick={() => (tile.renaming = true)}
			>{title}</span
		>
	{/snippet}
</TileContext>
<!-- Renamed (from ⌘K, or a double click), the focus comes back to the name. -->
<TileRename {tile} returnFocus={() => name} />

<style>
	.tile-name {
		cursor: default;
	}
	.tile-name:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
		border-radius: 4px;
	}
</style>
