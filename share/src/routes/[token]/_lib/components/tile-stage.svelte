<script lang="ts">
	import FileX from 'phosphor-svelte/lib/FileX';
	import HourglassMedium from 'phosphor-svelte/lib/HourglassMedium';
	import { onMount } from 'svelte';
	import LoadError from '#lib/components/load-error.svelte';
	import { KIND_SHARED_VIEWS } from '#lib/kinds/shared-views.js';
	import { m } from '#lib/paraglide/messages.js';
	import ProvidePictures from '#lib/pictures/provide-pictures.svelte';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import type { ActionWay } from '#lib/screen-actions.js';
	import type { SharedTile } from '../../../../server/store.js';

	/**
	 * The shared tile on its page: fetches the copy, reads it with its kind's reader and shows it
	 * in its kind's screen. `offer` is told what that screen can save, for the page's Download; null:
	 * the copy did not arrive, so there is nothing to save.
	 */
	let { tile, offer }: { tile: SharedTile; offer: (ways: ActionWay[] | null) => void } = $props();

	const kind = $derived(KIND_SHARED_VIEWS[tile.kind]);
	/** The copy arrived and is not what its kind can read. */
	class Unreadable extends Error {}
	/** The service has been used enough for today (server/limit.ts). */
	class RestsToday extends Error {}

	async function load() {
		if (!kind) throw new Unreadable();
		const [response, view, read] = await Promise.all([
			fetch(`/${tile.token}/file`),
			kind.view(),
			kind.read()
		]);
		if (!response.ok) {
			const said = (await response.json().catch(() => null)) as { code?: string } | null;
			if (said?.code === 'day_used_up') throw new RestsToday();
			throw new Error(`The copy answered ${response.status}.`);
		}
		const text = await response.text();
		try {
			return { View: view.default, ...read(text) };
		} catch {
			throw new Unreadable();
		}
	}

	// Only in the browser: the page itself says what it is, the copy follows.
	let opening = $state<ReturnType<typeof load> | null>(null);
	function open() {
		offer([]);
		opening = load();
		opening.catch((e) => e instanceof Unreadable || offer(null));
	}
	onMount(open);
</script>

{#snippet waiting()}
	<!-- loading: the copy is on its way -->
	<p class="sr-only" role="status">{m.shared_loading({ title: tile.title })}</p>
	<div class="waiting" data-fills={kind?.fills} aria-hidden="true">
		<Skeleton class="size-full rounded-lg" />
	</div>
{/snippet}

{#snippet unreadable()}
	<!-- unreadable: it is there, but nothing this page can show -->
	<Empty role="alert" class="flex-1 py-12">
		<EmptyHeader>
			<EmptyMedia variant="icon" tint="cream"><FileX aria-hidden="true" /></EmptyMedia>
			<EmptyTitle>{m.shared_unread_title()}</EmptyTitle>
			<EmptyDescription>{m.shared_unread_body()}</EmptyDescription>
		</EmptyHeader>
	</Empty>
{/snippet}

{#if opening}
	{#await opening}
		{@render waiting()}
	{:then { View, records, pictures }}
		<!-- data: the kind's own screen. What a stranger wrote may still break it: said here. -->
		<svelte:boundary failed={unreadable} onerror={() => offer([])}>
			<div class="tile" data-fills={kind?.fills}>
				<ProvidePictures {pictures}>
					<View title={tile.title} {records} {offer} />
				</ProvidePictures>
			</div>
		</svelte:boundary>
	{:catch e}
		{#if e instanceof Unreadable}
			{@render unreadable()}
		{:else if e instanceof RestsToday}
			<!-- rests: trying again today does not help -->
			<Empty role="alert" class="flex-1 py-12">
				<EmptyHeader>
					<EmptyMedia variant="icon" tint="sky"><HourglassMedium aria-hidden="true" /></EmptyMedia>
					<EmptyTitle>{m.shared_rests_title()}</EmptyTitle>
					<EmptyDescription>{m.shared_rests_body()}</EmptyDescription>
				</EmptyHeader>
			</Empty>
		{:else}
			<!-- error: the copy did not arrive -->
			<LoadError title={m.shared_broken_title()} description={m.shared_broken_body()}>
				{#snippet action()}
					<Button size="sm" onclick={open}>{m.action_retry()}</Button>
				{/snippet}
			</LoadError>
		{/if}
	{/await}
{:else}
	{@render waiting()}
{/if}

<style>
	.tile,
	.waiting {
		position: relative;
		width: 100%;
	}
	/* A sheet or a board takes the room there is and scrolls by itself. */
	.tile[data-fills],
	.waiting[data-fills] {
		flex: 1;
		min-height: 20rem;
	}
	.waiting:not([data-fills]) {
		width: min(100%, 39.5rem);
		height: 60dvh;
		margin: 32px auto 0;
	}
</style>
