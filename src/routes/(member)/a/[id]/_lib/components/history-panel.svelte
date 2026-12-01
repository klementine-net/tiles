<script lang="ts">
	import { useQuery } from 'convex-svelte';
	import ClockCounterClockwise from 'phosphor-svelte/lib/ClockCounterClockwise';
	import { api } from '#convex/_generated/api.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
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
	 */
	let { id, onclose }: { id: string; onclose: () => void } = $props();

	const history = useQuery(api.history.list, () => ({ artifactId: id }));
</script>

<PanelFrame title={m.history_title()} closeLabel={m.history_close()} {onclose}>
	<p class="mb-4 text-caption text-cream-ink-3">{m.history_note({ days: LIMITS.historyDays })}</p>
	{#if history.isLoading}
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
	{:else if history.data.versions.length === 0}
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
		{#if history.data.restoring}
			<p role="status" class="mb-2 flex items-center gap-2 text-caption text-cream-ink-2">
				<Spinner aria-hidden="true" />{m.history_restoring()}
			</p>
		{/if}
		<ItemGroup class="-mx-3">
			{#each history.data.versions as version (version.id)}
				<VersionRow {version} restoring={history.data.restoring} />
			{/each}
		</ItemGroup>
		{#if history.data.more}
			<p class="mt-3 text-caption text-cream-ink-3">
				{m.history_more({ count: history.data.versions.length, days: LIMITS.historyDays })}
			</p>
		{/if}
	{/if}
</PanelFrame>
