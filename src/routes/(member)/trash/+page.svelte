<script lang="ts">
	import { resolve } from '$app/paths';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import Trash from 'phosphor-svelte/lib/Trash';
	import { api } from '#convex/_generated/api.js';
	import { useAccount } from '#lib/account.svelte.js';
	import AccountError from '#lib/components/account-error.svelte';
	import Bar from '#lib/components/bar.svelte';
	import ConfirmDialog from '#lib/components/confirm-dialog.svelte';
	import LoadError from '#lib/components/load-error.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { arrive, glide, leave } from '#lib/list-motion.js';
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
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { offerActions } from '#lib/screen-actions.svelte.js';
	import ArtifactListSkeleton from '../../_lib/components/artifact-list-skeleton.svelte';
	import PageTitle from '../../_lib/components/page-title.svelte';
	import TrashRow from './_lib/components/trash-row.svelte';

	// The trash: what was moved there, newest first, to restore or delete for good; everything
	// in it goes by itself after LIMITS.trashDays (convex/purge.ts). Its name stands at the top
	// of the list; emptying it is in the slim bar under it, with where the screen sits.
	const account = useAccount();
	const client = useConvexClient();
	const workspaceId = $derived(
		account.state.status === 'ready' ? account.state.workspaceId : undefined
	);
	const trashed = useQuery(api.artifacts.trashed, () => (workspaceId ? { workspaceId } : 'skip'));
	const trail = [{ href: resolve('/'), label: m.home_title() }];
	let emptying = $state(false);
	let emptyKey = $state<HTMLButtonElement | null>(null);
	const count = $derived(trashed.data?.tiles.length ?? 0);
	const more = $derived(trashed.data?.more ?? false);
	// Quick find (⌘K) offers emptying too, while the bar's key is there.
	offerActions({
		heading: () => m.trash_title(),
		actions: () =>
			count > 0
				? [
						{
							id: 'empty',
							label: m.action_empty_trash(),
							icon: Trash,
							run: () => (emptying = true),
							destructive: true,
							takesFocus: true
						}
					]
				: []
	});

	async function emptyTrash() {
		if (!workspaceId) return;
		await client.mutation(api.artifacts.emptyTrash, { workspaceId });
		toast({ verb: m.toast_emptied(), title: m.trash_title() });
	}
</script>

<svelte:head><title>{m.trash_title()} · {m.brand()}</title></svelte:head>

<div class="column">
	<PageTitle>{m.trash_title()}</PageTitle>
	{#if account.state.status === 'error'}
		<!-- error: the account could not be set up -->
		<AccountError code={account.state.code} />
	{:else if !workspaceId || trashed.isLoading}
		<!-- loading: the rows' geometry -->
		<ArtifactListSkeleton />
	{:else if trashed.error}
		<!-- error: the trash could not be read (Convex retries on its own) -->
		<LoadError title={m.trash_error_title()} description={errorText(codeOf(trashed.error))} />
	{:else if trashed.data.tiles.length === 0}
		<!-- empty: nothing in the trash; say how long things wait here -->
		<Empty role="status" class="py-12">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><Trash aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.trash_empty_title()}</EmptyTitle>
				<EmptyDescription>{m.trash_empty_body({ days: LIMITS.trashDays })}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	{:else}
		<!-- data: newest first; each row restores or deletes for good on its own -->
		<div class="flex flex-col gap-3">
			<p class="text-caption text-cream-ink-2">{m.trash_body({ days: LIMITS.trashDays })}</p>
			<ItemGroup class="-mx-3">
				{#each trashed.data.tiles as tile (tile.id)}
					<div animate:glide in:arrive out:leave><TrashRow {tile} /></div>
				{/each}
			</ItemGroup>
			{#if more}
				<!-- past what is shown: the rest is older, and Empty trash takes it too -->
				<p class="text-caption text-cream-ink-3">{m.trash_more({ count })}</p>
			{/if}
		</div>
	{/if}
</div>
<!-- the name is the list's heading above, so it is not a second one here -->
<Bar {trail} title={m.trash_title()} heading={false}>
	{#if count > 0}
		<Button bind:ref={emptyKey} size="xs" variant="quiet" onclick={() => (emptying = true)}
			>{m.action_empty_trash()}</Button
		>
	{/if}
</Bar>

<ConfirmDialog
	bind:open={emptying}
	title={m.trash_empty_confirm_title()}
	body={more
		? m.trash_empty_confirm_body_all()
		: count === 1
			? m.trash_empty_confirm_body_one()
			: m.trash_empty_confirm_body_other({ count })}
	action={m.action_empty_trash()}
	onconfirm={emptyTrash}
	returnFocus={() => emptyKey}
/>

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
</style>
