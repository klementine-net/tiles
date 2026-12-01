<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import FolderSimple from 'phosphor-svelte/lib/FolderSimple';
	import Plus from 'phosphor-svelte/lib/Plus';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import NameDialog from '#lib/components/name-dialog.svelte';
	import { LIMITS } from '#lib/errors.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import { Item, ItemContent, ItemMedia, ItemTitle } from '#lib/registry/ui/item/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';

	/**
	 * The workspace's projects on Home: each opens its own page, and „New project“ names one
	 * and goes there, so the first thing can be started in it. Past two rows of them the rest
	 * fold away behind „Show all“, so the tiles below stay in reach (the rail lists every one).
	 */
	let { workspaceId }: { workspaceId: Id<'workspaces'> } = $props();

	const client = useConvexClient();
	const projects = useQuery(api.projects.list, () => ({ workspaceId }));
	let naming = $state(false);
	/** How many show before the rest fold away: two rows on the desk. */
	const FOLD = 8;
	let all = $state(false);

	async function create(name: string) {
		const id = await client.mutation(api.projects.create, { workspaceId, name });
		await goto(resolve('/(member)/p/[id]', { id }));
	}
</script>

<section aria-labelledby="projects-title" class="flex flex-col gap-2">
	<div class="flex min-h-8 items-center justify-between gap-3">
		<h2 id="projects-title" class="text-caption font-semibold text-cream-ink-2">
			{m.projects_title()}
		</h2>
		<Button variant="quiet" size="xs" onclick={() => (naming = true)}>
			<Plus aria-hidden="true" />{m.project_new()}
		</Button>
	</div>
	{#if projects.isLoading}
		<!-- loading: the tiles' geometry -->
		<div class="grid" aria-hidden="true">
			<Skeleton class="h-14 rounded-lg" />
			<Skeleton class="h-14 rounded-lg" />
		</div>
	{:else if projects.error}
		<!-- error: the projects could not be read; the artifacts below are all still there -->
		<p role="alert" class="text-caption text-cream-ink-2">{m.projects_error()}</p>
	{:else if projects.data.length === 0}
		<!-- empty: no project yet; say what one is for -->
		<p class="text-caption text-cream-ink-3">{m.projects_empty()}</p>
	{:else}
		<!-- data: by name; many: the first two rows, and a key for the rest -->
		{@const shown = all ? projects.data : projects.data.slice(0, FOLD)}
		<div class="grid">
			{#each shown as project (project.id)}
				<Item variant="card" size="sm">
					{#snippet child({ props })}
						<a {...props} href={resolve('/(member)/p/[id]', { id: project.id })}>
							<ItemMedia><FolderSimple aria-hidden="true" /></ItemMedia>
							<ItemContent class="min-w-0">
								<!-- one line: `text-nowrap` takes the place of the title's own `text-pretty`,
								     which would wrap it again -->
								<ItemTitle class="truncate text-nowrap" title={project.name}
									>{project.name}</ItemTitle
								>
							</ItemContent>
						</a>
					{/snippet}
				</Item>
			{/each}
		</div>
		{#if projects.data.length > FOLD}
			<Button
				variant="quiet"
				size="xs"
				class="self-start"
				aria-expanded={all}
				onclick={() => (all = !all)}
			>
				{all ? m.projects_show_fewer() : m.projects_show_all({ count: projects.data.length })}
			</Button>
		{/if}
	{/if}
</section>

<NameDialog
	bind:open={naming}
	title={m.project_new()}
	label={m.project_name()}
	action={m.project_create()}
	maxlength={LIMITS.projectName}
	onsave={create}
/>

<style>
	.grid {
		display: grid;
		/* two to a row on a phone, four on the desk */
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
		gap: var(--card-gap, 8px);
	}
	.grid :global(a) {
		text-decoration: none;
	}
</style>
