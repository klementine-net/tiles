<script lang="ts">
	import type { Snippet } from 'svelte';
	import PushPinSimple from 'phosphor-svelte/lib/PushPinSimple';
	import PushPinSimpleSlash from 'phosphor-svelte/lib/PushPinSimpleSlash';
	import { TileActions, TileContext, TileRename } from '#lib/components/tile-menu/index.js';
	import { provideTabPins } from '#lib/desktop/tab-pins.svelte.js';
	import { pathOf, type Tab } from '#lib/desktop/tabs.js';
	import { m } from '#lib/paraglide/messages.js';
	import {
		ContextMenu,
		ContextMenuContent,
		ContextMenuItem,
		ContextMenuTrigger
	} from '#lib/registry/ui/context-menu/index.js';

	/**
	 * A tab's right-click menu. A tab on a tile has the tile menu (the same as its row in the
	 * rail, with „Pin tab“), and a double click on it renames the tile (`rename`); a tab on
	 * another page (Home, a project) only pins. `children` is the tab: spread `props` on it.
	 */
	let {
		tab,
		name,
		pinned,
		onpin,
		onopen,
		children
	}: {
		tab: Tab;
		name: string;
		pinned: boolean;
		onpin: () => void;
		/** Shows a page of the app in this tab (an export asked for from its menu). */
		onopen: (url: string) => void;
		children: Snippet<[Record<string, unknown>, (() => void) | undefined]>;
	} = $props();

	// The tab's frame is no stop of its own (a menu's trigger would be, tabindex -1): only tabs
	// stand in a tablist, and the tab is the button inside it.
	const unfocused = (props: Record<string, unknown>) =>
		Object.fromEntries(Object.entries(props).filter(([name]) => name !== 'tabindex'));
	const tileId = $derived(/^\/a\/([^/?#]+)/.exec(pathOf(tab.url))?.[1] ?? '');
	// „Pin tab“ in the tile menu here is this tab's own, whatever other tab shows the tile.
	provideTabPins({ pinned: () => pinned, toggle: () => onpin() });
	const tile = new TileActions(() => ({ id: tileId, title: name }), { open: (url) => onopen(url) });
</script>

{#if tileId}
	<TileContext {tile}>
		{#snippet children(props)}{@render content(props, () => (tile.renaming = true))}{/snippet}
	</TileContext>
	<TileRename {tile} />
{:else}
	<ContextMenu>
		<ContextMenuTrigger>
			{#snippet child({ props })}{@render content(props, undefined)}{/snippet}
		</ContextMenuTrigger>
		<ContextMenuContent>
			<ContextMenuItem onSelect={onpin}>
				{#if pinned}
					<PushPinSimpleSlash aria-hidden="true" />{m.action_unpin_tab()}
				{:else}
					<PushPinSimple aria-hidden="true" />{m.action_pin_tab()}
				{/if}
			</ContextMenuItem>
		</ContextMenuContent>
	</ContextMenu>
{/if}

{#snippet content(props: Record<string, unknown>, rename: (() => void) | undefined)}
	{@render children(unfocused(props), rename)}
{/snippet}
