<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Id } from '#convex/_generated/dataModel.js';
	import FullNameHint from '#lib/components/full-name-hint.svelte';
	import {
		TileActions,
		TileContext,
		TileMenu,
		TileRename
	} from '#lib/components/tile-menu/index.js';
	import { KIND, type Kind } from '#lib/kinds/index.js';
	import { startTileDrag } from '#lib/tile-drag.js';

	/**
	 * One tile in the rail: its glyph and name, the way to it. Its ⋯ key opens the tile menu
	 * (always there on the tile that is open, on the others while pointed at or focused), a
	 * right-click anywhere on the row opens the same menu, and a double click on the name renames
	 * it. A name too long for the rail is whole in a hint. `filed`: the row can be dragged onto
	 * a folder or the Trash, like a row of a list, and it says where the tile is filed (a pinned
	 * tile's row does not know, and its menu reads it when it opens).
	 */
	let {
		tile,
		workspaceId,
		filed,
		current
	}: {
		tile: { id: Id<'artifacts'>; kind: Kind; title: string };
		workspaceId: Id<'workspaces'>;
		filed?: { projectId?: Id<'projects'> };
		/** Whether an address is the open page's. */
		current: (href: string) => 'page' | undefined;
	} = $props();

	const Icon = $derived(KIND[tile.kind].icon);
	const href = $derived(resolve('/(member)/a/[id]', { id: tile.id }));
	const actions = new TileActions(() => ({
		id: tile.id,
		kind: tile.kind,
		title: tile.title,
		workspaceId,
		...(filed ? { projectId: filed.projectId, template: false } : {})
	}));
	let key = $state<HTMLButtonElement | null>(null);
</script>

<TileContext tile={actions}>
	{#snippet children(menu)}
		<div {...menu} class="nav-item sub rail-tile">
			<FullNameHint name={tile.title} side="right">
				{#snippet children(hint)}
					<a
						{...hint}
						{href}
						aria-current={current(href)}
						ondblclick={() => (actions.renaming = true)}
						ondragstart={filed
							? (event) =>
									startTileDrag(
										event,
										{ id: tile.id, title: tile.title, projectId: filed.projectId },
										href
									)
							: undefined}
					>
						<Icon size={16} aria-hidden="true" /><span class="truncate" data-name>{tile.title}</span
						>
					</a>
				{/snippet}
			</FullNameHint>
			<TileMenu tile={actions} bind:ref={key} class="more" />
		</div>
	{/snippet}
</TileContext>
<TileRename tile={actions} returnFocus={() => key} />

<style>
	/* The row is the rail's place (nav-item): its link takes the room, the ⋯ key sits at its
	   end, as a folder's row has its key at its start. */
	.rail-tile {
		padding: 0;
		gap: 0;
	}
	.rail-tile:has(a[aria-current='page']),
	.rail-tile[data-state='open'] {
		background: var(--surface);
		color: var(--cream-ink);
	}
	.rail-tile:has(a[aria-current='page']) {
		font-weight: 600;
	}
	a {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		height: 100%;
		padding: 0 4px 0 10px;
		color: inherit;
		text-decoration: none;
	}
	a:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
		border-radius: 10px;
	}
	/* The ⋯ key: on the open tile, and on another while it is pointed at, focused, or its menu
	   is open. Hidden, it keeps its room, so the name never shifts under the pointer. */
	.rail-tile :global(.more) {
		flex: none;
		width: 24px;
		height: 24px;
		margin-right: 3px;
		opacity: 0;
	}
	.rail-tile:hover :global(.more),
	.rail-tile:focus-within :global(.more),
	.rail-tile:has(a[aria-current='page']) :global(.more),
	.rail-tile :global(.more[data-state='open']) {
		opacity: 1;
	}
</style>
