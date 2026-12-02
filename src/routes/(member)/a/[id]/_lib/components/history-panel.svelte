<script lang="ts">
	import { usePaginatedQuery, useQuery } from 'convex-svelte';
	import ClockCounterClockwise from 'phosphor-svelte/lib/ClockCounterClockwise';
	import { api } from '#convex/_generated/api.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { ItemGroup } from '#lib/registry/ui/item/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { Spinner } from '#lib/registry/ui/spinner/index.js';
	import PanelFrame from './panel-frame.svelte';
	import VersionRow from './version-row.svelte';

	/**
	 * The panel beside a tile, on its History: the versions kept at the end of each editing
	 * session, newest first, each with who changed it and Restore. Restoring keeps what is there
	 * now as a version first, so the toast's Undo (or that version's Restore) takes it back.
	 * Versions are kept for good: a page at a time, „Show more“ under the list reads the next.
	 */
	let { id, onclose }: { id: string; onclose: () => void } = $props();

	const PAGE = 50;
	const history = usePaginatedQuery(api.history.listPage, () => ({ artifactId: id }), {
		initialNumItems: PAGE
	});
	const restoring = useQuery(api.history.restoring, () => ({ artifactId: id }));
	// Until it is known, no restore is taken to run: Restore itself refuses a second one.
	const busy = $derived(restoring.data ?? false);
</script>

<PanelFrame title={m.history_title()} closeLabel={m.history_close()} {onclose}>
	<p class="mb-4 text-caption text-cream-ink-3">{m.history_note()}</p>
	{#if history.status === 'LoadingFirstPage' && !history.error}
		<!-- loading: the rows' geometry -->
		<div class="flex flex-col gap-4" aria-hidden="true">
			{#each [0, 1, 2] as row (row)}
				<div class="flex flex-col gap-1.5">
					<Skeleton class="h-4 w-36" />
					<Skeleton class="h-3 w-24" />
				</div>
			{/each}
		</div>
	{:else if history.error}
		<!-- error: the versions could not be read; the tile itself is still there -->
		<LoadError title={m.history_error()} description={errorText(codeOf(history.error))} />
	{:else if history.results.length === 0}
		<!-- empty: none kept yet; the first follows the next change -->
		<Empty role="status" class="py-8">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"
					><ClockCounterClockwise aria-hidden="true" /></EmptyMedia
				>
				<EmptyTitle>{m.history_empty_title()}</EmptyTitle>
				<EmptyDescription>{m.history_empty_body()}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	{:else}
		<!-- data: newest first; while a restore runs the rows wait -->
		{#if busy}
			<p role="status" class="mb-2 flex items-center gap-2 text-caption text-cream-ink-2">
				<Spinner aria-hidden="true" />{m.history_restoring()}
			</p>
		{/if}
		<ItemGroup class="-mx-3">
			{#each history.results as version (version.id)}
				<VersionRow {version} restoring={busy} />
			{/each}
		</ItemGroup>
		{#if history.status !== 'Exhausted'}
			<!-- more: older versions, a page at a time -->
			<div class="mt-3 flex justify-center">
				<Button
					variant="secondary"
					size="sm"
					loading={history.status === 'LoadingMore'}
					onclick={() => history.loadMore(PAGE)}>{m.list_more()}</Button
				>
			</div>
		{/if}
	{/if}
</PanelFrame>
