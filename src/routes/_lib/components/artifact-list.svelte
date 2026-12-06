<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { usePaginatedQuery, useQuery } from 'convex-svelte';
	import ArrowRight from 'phosphor-svelte/lib/ArrowRight';
	import Tray from 'phosphor-svelte/lib/Tray';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
	import type { Kind } from '#lib/kinds/index.js';
	import { arrive, glide, leave } from '#lib/list-motion.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button, buttonVariants } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { ItemGroup } from '#lib/registry/ui/item/index.js';
	import ArtifactListSkeleton from './artifact-list-skeleton.svelte';
	import ArtifactRow from './artifact-row.svelte';

	/**
	 * The artifacts of a workspace, most recently changed first: all of them (All tiles, with
	 * `kind` one kind of them), with `projectId` the ones filed in that folder, or with `recent`
	 * only the ones changed last (Home), which ends in the way to all of them. A page at a
	 * time: „Show more“ under the list reads the next. A tile that arrives or leaves, by
	 * anyone's hand, has the others make room. `heading`: false where the screen's own heading
	 * names the list (All tiles).
	 */
	let {
		workspaceId,
		projectId,
		kind,
		recent,
		heading = true
	}: {
		workspaceId: Id<'workspaces'>;
		projectId?: Id<'projects'>;
		kind?: Kind;
		/** Show only this many, the ones changed last. */
		recent?: number;
		heading?: boolean;
	} = $props();

	const PAGE = 50;
	const artifacts = usePaginatedQuery(
		api.artifacts.listPage,
		() => ({ workspaceId, projectId, kind }),
		// A list keeps the size it was made with.
		{ initialNumItems: untrack(() => recent) ?? PAGE }
	);
	// Across folders a row names the one it is filed in; inside a folder that would repeat the title.
	const projects = useQuery(api.projects.list, () => (projectId ? 'skip' : { workspaceId }));
	const projectName = $derived(new Map((projects.data ?? []).map((p) => [p.id, p.name])));
	// A page that is followed live grows as tiles are made: Home still shows the newest `recent`.
	const shown = $derived(recent ? artifacts.results.slice(0, recent) : artifacts.results);
</script>

<section
	aria-labelledby={heading ? 'recent-title' : undefined}
	aria-label={heading ? undefined : m.all_tiles_title()}
	class="flex flex-col gap-2"
>
	{#if heading}
		<h2 id="recent-title" class="text-caption font-semibold text-cream-ink-2">
			{m.recent_title()}
		</h2>
	{/if}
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
	{:else if artifacts.results.length === 0 && kind}
		<!-- no results: none of the chosen kind; the filter above is the way out -->
		<Empty role="status" class="py-10">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><Tray aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.all_tiles_none_title()}</EmptyTitle>
				<EmptyDescription>{m.all_tiles_none_body()}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	{:else if artifacts.results.length === 0}
		<!-- empty: nothing made yet. On Home the band above starts one, an agent can too (until
		     one is connected, connect-agent.svelte stands above as well); All tiles points there -->
		<Empty role="status" class="py-10">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><Tray aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.home_empty_title()}</EmptyTitle>
				<EmptyDescription
					>{recent ? m.home_empty_body() : m.all_tiles_empty_body()}</EmptyDescription
				>
			</EmptyHeader>
		</Empty>
	{:else}
		<!-- data: most recently changed first -->
		<ItemGroup class="-mx-3">
			{#each shown as artifact (artifact.id)}
				<div animate:glide in:arrive out:leave>
					<ArtifactRow
						{artifact}
						{workspaceId}
						project={artifact.projectId && projectName.get(artifact.projectId)}
					/>
				</div>
			{/each}
		</ItemGroup>
		{#if recent}
			<!-- Home shows the ones changed last; every tile is one press away -->
			<a
				class={buttonVariants({ variant: 'quiet', size: 'sm', class: 'self-start no-underline' })}
				href={resolve('/(member)/tiles')}
			>
				{m.all_tiles_title()}<ArrowRight aria-hidden="true" />
			</a>
		{:else if artifacts.status !== 'Exhausted'}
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
