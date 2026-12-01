<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { useQuery } from 'convex-svelte';
	import FolderSimple from 'phosphor-svelte/lib/FolderSimple';
	import { api } from '#convex/_generated/api.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import {
		Empty,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import ArtifactList from '../../../_lib/components/artifact-list.svelte';
	import ArtifactListSkeleton from '../../../_lib/components/artifact-list-skeleton.svelte';
	import Bar from '#lib/components/bar.svelte';
	import NewBand from '../../../_lib/components/new-band.svelte';
	import PageTitle from '../../../_lib/components/page-title.svelte';
	import ProjectMenu from './_lib/components/project-menu.svelte';

	// One project: its name, what can be started in it, and what is filed in it. Under the list,
	// the slim bar: where the project sits and what one does with it as a whole (its menu).
	const id = $derived(page.params.id!);
	const project = useQuery(api.projects.get, () => ({ projectId: id }));
	const code = $derived(project.error ? codeOf(project.error) : undefined);
	const trail = [{ href: resolve('/'), label: m.home_title() }];
	// While it is being removed, the screen waits instead of saying the project is gone.
	let removing = $state(false);
</script>

<svelte:head
	><title>{project.data ? `${project.data.name} · ${m.brand()}` : m.brand()}</title></svelte:head
>

{#if project.isLoading || removing}
	<!-- loading: the name's and the rows' geometry, until the project is known -->
	<div class="column">
		<PageTitle loading />
		<ArtifactListSkeleton />
	</div>
	<Bar {trail} loading />
{:else if code === 'project_not_found'}
	<!-- gone: it was removed, or it is another workspace's; what was in it is on Home -->
	<div class="column">
		<Empty role="status" class="py-12">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><FolderSimple aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.project_missing_title()}</EmptyTitle>
				<EmptyDescription>{m.project_missing_body()}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	</div>
	<Bar {trail} />
{:else if project.error}
	<!-- error: the project could not be read; the body says so -->
	<div class="column">
		<LoadError title={m.project_error_title()} description={errorText(code)} />
	</div>
	<Bar {trail} />
{:else}
	<!-- data: the name, then the band (it files what it starts here) and the list, which
	     resolves its own states -->
	{@const p = project.data}
	<div class="column">
		<PageTitle>{p.name}</PageTitle>
		<div class="flex flex-col gap-8">
			<NewBand workspaceId={p.workspaceId} projectId={p.id} />
			<ArtifactList workspaceId={p.workspaceId} projectId={p.id} />
		</div>
	</div>
	<!-- the name is the list's heading above, so it is not a second one here -->
	<Bar {trail} title={p.name} heading={false}>
		<ProjectMenu project={p} onremoving={(r) => (removing = r)} />
	</Bar>
{/if}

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
