<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { useAccount } from '#lib/account.svelte.js';
	import AccountError from '#lib/components/account-error.svelte';
	import Bar from '#lib/components/bar.svelte';
	import { KIND, KINDS, type Kind } from '#lib/kinds/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { ToggleGroup, ToggleGroupItem } from '#lib/registry/ui/toggle-group/index.js';
	import ArtifactList from '../../_lib/components/artifact-list.svelte';
	import ArtifactListSkeleton from '../../_lib/components/artifact-list-skeleton.svelte';
	import PageTitle from '../../_lib/components/page-title.svelte';
	import ProjectList from '../../_lib/components/project-list.svelte';

	// All tiles: every tile of the workspace by when it changed, all of them or one kind at a
	// time. The kind stands in the address (`?kind=sheet`), so Back and a reload keep it. Where
	// there is no rail to carry the folders (a narrow screen), they stand here.
	const account = useAccount();
	const kind = $derived.by<Kind | undefined>(() => {
		const asked = page.url.searchParams.get('kind');
		return KINDS.find((one) => one === asked);
	});
	const trail = [{ href: resolve('/'), label: m.home_title() }];

	function choose(next: string | undefined) {
		const to = KINDS.find((one) => one === next);
		const address = resolve('/(member)/tiles') + (to ? `?kind=${to}` : '');
		// The filter is the same place: it takes the place of the entry, and the focus stays on it.
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() above
		void goto(address, { replace: true, reset: false });
	}
</script>

<svelte:head><title>{m.all_tiles_title()} · {m.brand()}</title></svelte:head>

<div class="column">
	<PageTitle>{m.all_tiles_title()}</PageTitle>
	{#if account.state.status === 'error'}
		<!-- error: the account could not be set up -->
		<AccountError code={account.state.code} />
	{:else if account.state.status !== 'ready'}
		<!-- loading: the rows' geometry -->
		<ArtifactListSkeleton />
	{:else}
		<!-- data: the filter, then the list, which resolves its own states -->
		{@const workspaceId = account.state.workspaceId}
		<div class="flex flex-col gap-6">
			<div class="folders"><ProjectList {workspaceId} /></div>
			<ToggleGroup
				type="single"
				aria-label={m.filter_kind()}
				value={kind ?? 'all'}
				onValueChange={(next: string) => choose(next || undefined)}
			>
				<ToggleGroupItem value="all">{m.filter_all()}</ToggleGroupItem>
				{#each KINDS as one (one)}
					<ToggleGroupItem value={one}>{KIND[one].plural()}</ToggleGroupItem>
				{/each}
			</ToggleGroup>
			{#key kind}
				<ArtifactList {workspaceId} {kind} heading={false} />
			{/key}
		</div>
	{/if}
</div>
<!-- the name is the list's heading above, so it is not a second one here -->
<Bar {trail} title={m.all_tiles_title()} heading={false} />

<style>
	.column {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 22px 30px 60px;
	}
	.column > :global(*) {
		max-width: 46.5rem;
		margin-inline: auto;
	}
	/* The folders stand here only where there is no rail to carry them (a narrow screen; never
	   in a tab of the desktop window, whose rail is the window's). */
	.folders {
		display: none;
	}
	@media (max-width: 860px) {
		:global(.app:not([data-rail='none'])) .folders {
			display: block;
		}
	}
</style>
