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
	 * it. The key lies over the row's end: the name has the row's whole width and makes room for
	 * the key only while it shows. A name too long for the rail is whole in a hint. `filed`: the
	 * row can be dragged onto a folder or the Trash, like a row of a list, and it says where the
	 * tile is filed (a pinned tile's row does not know, and its menu reads it when it opens).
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
	/* The row is the rail's place (nav-item): its link is the whole row, and the ⋯ key lies over
	   its end. The rail gives every place its own padding; this row has none, and says so with
	   all of its classes, or the rail's rule wins and the name's room ends 10px early. */
	.nav-item.sub.rail-tile {
		position: relative;
		padding: 0;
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
		padding: 0 10px;
		color: inherit;
		text-decoration: none;
	}
	a:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
		border-radius: 10px;
	}
	/* The ⋯ key: on the open tile, and on another while it is pointed at, focused, or one of its
	   menus is open (the key's, or the row's right-click menu). Hidden, it takes no room and no
	   press: the name runs to the row's end, and a press there is a press on the link. */
	.rail-tile :global(.more) {
		position: absolute;
		top: 3px;
		right: 3px;
		width: 24px;
		height: 24px;
		opacity: 0;
		pointer-events: none;
	}
	.rail-tile:hover :global(.more),
	.rail-tile:focus-within :global(.more),
	.rail-tile:has(a[aria-current='page']) :global(.more),
	.rail-tile[data-state='open'] :global(.more),
	.rail-tile :global(.more[data-state='open']) {
		opacity: 1;
		pointer-events: auto;
	}
	/* Only while the key shows does the name give it room (the key's 24px, 3px to the row's
	   end and 4px before it), and is cut off there. It starts where it started, so it never
	   moves under the pointer. */
	.rail-tile:hover a,
	.rail-tile:focus-within a,
	.rail-tile a[aria-current='page'],
	.rail-tile[data-state='open'] a,
	.rail-tile:has(:global(.more[data-state='open'])) a {
		padding-right: 31px;
	}
</style>
