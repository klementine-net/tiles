<script lang="ts">
	import DotsThree from 'phosphor-svelte/lib/DotsThree';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { DropdownMenu, DropdownMenuTrigger } from '#lib/registry/ui/dropdown-menu/index.js';
	import { cn } from '#lib/utils.js';
	import type { TileActions } from './tile-actions.svelte.js';
	import TileMenuContent from './tile-menu-content.svelte';

	/**
	 * A tile's ⋯ key, with the tile menu under it (tile-actions.svelte.ts): on its row in a list
	 * and in the rail. The rename dialog gives the focus back to this key (`ref`).
	 */
	let {
		tile,
		ref = $bindable(null),
		class: className
	}: {
		tile: TileActions;
		ref?: HTMLButtonElement | null;
		class?: string;
	} = $props();
</script>

<DropdownMenu onOpenChange={(open) => open && (tile.asked = true)}>
	<DropdownMenuTrigger>
		{#snippet child({ props })}
			<Button
				{...props}
				bind:ref
				variant="quiet"
				size="icon-sm"
				class={cn(className)}
				aria-label={m.menu_more({ title: tile.tile.title })}
			>
				<DotsThree weight="bold" aria-hidden="true" />
			</Button>
		{/snippet}
	</DropdownMenuTrigger>
	<TileMenuContent {tile} parts="dropdown" />
</DropdownMenu>
