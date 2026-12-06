<script lang="ts">
	import NameDialog from '#lib/components/name-dialog.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { TileActions } from './tile-actions.svelte.js';

	/**
	 * The dialog that renames a tile: opened by the tile menu's Rename and by a double click on
	 * the tile's name (its row, its tab, its name in its bar). `returnFocus` is what gets the
	 * focus back.
	 */
	let {
		tile,
		returnFocus
	}: {
		tile: TileActions;
		returnFocus?: () => HTMLElement | null;
	} = $props();
</script>

<NameDialog
	bind:open={tile.renaming}
	title={m.action_rename()}
	label={m.field_title()}
	action={m.action_save()}
	value={tile.tile.title}
	maxlength={LIMITS.title}
	{returnFocus}
	onsave={tile.rename}
/>
