<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ContextMenu, ContextMenuTrigger } from '#lib/registry/ui/context-menu/index.js';
	import type { TileActions } from './tile-actions.svelte.js';
	import TileMenuContent from './tile-menu-content.svelte';

	/**
	 * The tile menu (tile-actions.svelte.ts) on a right-click: around a tile's row in the rail
	 * and in lists, its tab, and its name in its bar. `children` is the element the menu opens
	 * on; spread `props` on it.
	 *
	 * @example
	 * <TileContext {tile}>{#snippet children(props)}<li {...props}>…</li>{/snippet}</TileContext>
	 */
	let {
		tile,
		children
	}: {
		tile: TileActions;
		children: Snippet<[Record<string, unknown>]>;
	} = $props();

	// The element keeps its own slot (a list's row is an `item`): the trigger's would replace it.
	const own = (props: Record<string, unknown>) =>
		Object.fromEntries(Object.entries(props).filter(([name]) => name !== 'data-slot'));
</script>

<ContextMenu onOpenChange={(open) => open && (tile.asked = true)}>
	<ContextMenuTrigger>
		{#snippet child({ props })}{@render children(own(props))}{/snippet}
	</ContextMenuTrigger>
	<TileMenuContent {tile} parts="context" />
</ContextMenu>
