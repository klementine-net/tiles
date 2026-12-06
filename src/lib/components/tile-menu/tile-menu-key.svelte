<script lang="ts">
	import { TileActions, type MenuFailure, type TileRef } from './tile-actions.svelte.js';
	import TileMenu from './tile-menu.svelte';
	import TileRename from './tile-rename.svelte';

	/**
	 * A tile's ⋯ key with the tile menu and its rename dialog, for a row that needs nothing more
	 * of the menu (a template in Home's band). A row that also opens it on a right-click or
	 * renames on a double click makes its own TileActions.
	 */
	let {
		tile: ref,
		onfailure
	}: {
		tile: TileRef;
		onfailure?: (failure: MenuFailure | null) => void;
	} = $props();

	const tile = new TileActions(() => ref, { onfailure: (f) => onfailure?.(f) });
	let key = $state<HTMLButtonElement | null>(null);
</script>

<TileMenu {tile} bind:ref={key} />
<TileRename {tile} returnFocus={() => key} />
