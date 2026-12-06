<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { usePaginatedQuery } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { KIND } from '#lib/kinds/index.js';
	import { arrive, glide, leave } from '#lib/list-motion.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { startTileDrag } from '#lib/tile-drag.js';

	/**
	 * Tiles in the rail, changed last first: the ones filed in a folder (`projectId`), or the
	 * ones filed in none. The first `count` of them; when there are more, the last row leads to
	 * the place that lists every one (`more`). Each is a place, and can be dragged onto a
	 * folder or the Trash like a row of a list. The rail styles the rows (`nav-item`).
	 */
	let {
		workspaceId,
		projectId,
		count,
		more: all,
		current
	}: {
		workspaceId: Id<'workspaces'>;
		projectId?: Id<'projects'>;
		count: number;
		/** Where every one of them is listed. */
		more: string;
		/** Whether an address is the open page's. */
		current: (href: string) => 'page' | undefined;
	} = $props();

	const tiles = usePaginatedQuery(
		api.artifacts.listPage,
		() => (projectId ? { workspaceId, projectId } : { workspaceId, loose: true }),
		// A list keeps the size it was made with.
		{ initialNumItems: untrack(() => count) }
	);
	// A page that is followed live grows as tiles are made: the rail still shows the first `count`.
	const shown = $derived(tiles.results.slice(0, count));
	const more = $derived(tiles.results.length > count || tiles.status !== 'Exhausted');
</script>

{#if tiles.error}
	<!-- error: these tiles could not be read; the rest of the rail works -->
	<p role="alert" class="quiet-line">{m.rail_tiles_error()}</p>
{:else if tiles.status === 'LoadingFirstPage'}
	<!-- loading: the rows' geometry -->
	<div class="flex flex-col gap-1.5 px-2.5 py-1" aria-hidden="true">
		<Skeleton class="h-5 w-3/4" />
		<Skeleton class="h-5 w-1/2" />
	</div>
{:else if tiles.results.length === 0}
	<!-- empty: a folder says so; with no loose tiles there is simply nothing under the folders -->
	{#if projectId}<p class="quiet-line">{m.rail_folder_empty()}</p>{/if}
{:else}
	<!-- data: changed last first -->
	<ul>
		{#each shown as tile (tile.id)}
			{@const Icon = KIND[tile.kind].icon}
			{@const href = resolve('/(member)/a/[id]', { id: tile.id })}
			<li animate:glide in:arrive out:leave>
				<a
					class="nav-item sub"
					{href}
					aria-current={current(href)}
					ondragstart={(event) =>
						startTileDrag(
							event,
							{ id: tile.id, title: tile.title, projectId: tile.projectId },
							href
						)}
				>
					<Icon size={16} aria-hidden="true" /><span class="truncate">{tile.title}</span>
				</a>
			</li>
		{/each}
		{#if more}
			<!-- more than the rail shows: the place that lists every one -->
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes resolve() -->
			<li><a class="nav-item sub more" href={all}>{m.rail_show_all()}</a></li>
		{/if}
	</ul>
{/if}
