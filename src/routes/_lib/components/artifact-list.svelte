<script lang="ts">
	import { usePaginatedQuery, useQuery } from 'convex-svelte';
	import Tray from 'phosphor-svelte/lib/Tray';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { arrive, glide, leave } from '#lib/list-motion.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyContent,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { ItemGroup } from '#lib/registry/ui/item/index.js';
	import ArtifactListSkeleton from './artifact-list-skeleton.svelte';
	import ArtifactRow from './artifact-row.svelte';
	import { openSettings } from '../settings.js';

	/**
	 * The artifacts of a workspace, most recently changed first: all of them (Home), or with
	 * `projectId` the ones filed in that project. A page at a time: „Show more“ under the list
	 * reads the next. A tile that arrives or leaves, by anyone's hand, has the others make room.
	 */
	let { workspaceId, projectId }: { workspaceId: Id<'workspaces'>; projectId?: Id<'projects'> } =
		$props();

	const PAGE = 50;
	const artifacts = usePaginatedQuery(api.artifacts.listPage, () => ({ workspaceId, projectId }), {
		initialNumItems: PAGE
	});
	// Home names the project a row is filed in; inside a project that would repeat the title.
	const projects = useQuery(api.projects.list, () => (projectId ? 'skip' : { workspaceId }));
	const projectName = $derived(new Map((projects.data ?? []).map((p) => [p.id, p.name])));
</script>

<section aria-labelledby="recent-title" class="flex flex-col gap-2">
	<h2 id="recent-title" class="text-caption font-semibold text-cream-ink-2">{m.recent_title()}</h2>
	{#if artifacts.error}
		<!-- error: the query failed (Convex retries on its own; the words say what to do) -->
		<LoadError title={m.list_error_title()} description={errorText(codeOf(artifacts.error))} />
	{:else if artifacts.status === 'LoadingFirstPage'}
		<!-- loading: the rows' geometry -->
		<ArtifactListSkeleton />
	{:else if artifacts.results.length === 0 && projectId}
		<!-- empty, in a project: nothing filed here yet; the band above and Home are the ways -->
		<Empty role="status" class="py-10">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><Tray aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.project_empty_title()}</EmptyTitle>
				<EmptyDescription>{m.project_empty_body()}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	{:else if artifacts.results.length === 0}
		<!-- empty, on Home: nothing made yet; the band above starts one, an agent can too -->
		<Empty role="status" class="py-10">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><Tray aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.home_empty_title()}</EmptyTitle>
				<EmptyDescription>{m.home_empty_body()}</EmptyDescription>
			</EmptyHeader>
			<EmptyContent>
				<Button
					variant="secondary"
					size="sm"
					aria-haspopup="dialog"
					onclick={() => openSettings('agents')}>{m.home_empty_action()}</Button
				>
			</EmptyContent>
		</Empty>
	{:else}
		<!-- data: most recently changed first -->
		<ItemGroup class="-mx-3">
			{#each artifacts.results as artifact (artifact.id)}
				<div animate:glide in:arrive out:leave>
					<ArtifactRow
						{artifact}
						{workspaceId}
						project={artifact.projectId && projectName.get(artifact.projectId)}
					/>
				</div>
			{/each}
		</ItemGroup>
		{#if artifacts.status !== 'Exhausted'}
			<!-- more: older tiles, a page at a time -->
			<Button
				variant="secondary"
				size="sm"
				class="self-center"
				loading={artifacts.status === 'LoadingMore'}
				onclick={() => artifacts.loadMore(PAGE)}>{m.list_more()}</Button
			>
		{/if}
	{/if}
</section>
