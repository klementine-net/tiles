<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { useQuery } from 'convex-svelte';
	import Question from 'phosphor-svelte/lib/Question';
	import { api } from '#convex/_generated/api.js';
	import Bar from '#lib/components/bar.svelte';
	import LoadError from '#lib/components/load-error.svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { KIND, type Kind } from '#lib/kinds/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import { provideRoom } from '#lib/comments/room.svelte.js';
	import { providePlace } from '#lib/place.svelte.js';
	import { provideSidePanel } from '#lib/side-panel.svelte.js';
	import { onMount } from 'svelte';
	import CommentsPanel from './_lib/components/comments-panel.svelte';
	import HistoryPanel from './_lib/components/history-panel.svelte';
	import InfoPanel from './_lib/components/info-panel.svelte';
	import {
		Empty,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';

	// One artifact, with the panel beside it (Comments, Info or History). What kind it is decides its screen (a document's paper, a board's canvas, a
	// sheet's grid); the kind brings that screen, this page only finds it (src/lib/kinds).
	const id = $derived(page.params.id!);
	const head = useQuery(api.artifacts.head, () => ({ artifactId: id }));
	const code = $derived(head.error ? codeOf(head.error) : undefined);
	// A kind this window does not know (an older window after an update) has no entry.
	const kind = $derived(
		head.data && head.data.kind in KIND ? KIND[head.data.kind as Kind] : undefined
	);
	// The kind's screen is its own chunk, loaded when the first artifact of that kind is opened.
	const view = $derived(kind?.view());

	// Where it sits: Home, then the project it is filed in; every kind's bar reads it from here.
	const trail = $derived.by(() => {
		const home = { href: resolve('/'), label: m.home_title() };
		const project = head.data?.project;
		return project
			? [home, { href: resolve('/(member)/p/[id]', { id: project.id }), label: project.name }]
			: [home];
	});
	const panel = provideSidePanel();
	onMount(() => panel.load());
	// The comments' state, shared by the kind's screen (what it points at, its pins) and the
	// panel beside it. A fresh one per artifact: another tile's selection means nothing here.
	const room = provideRoom();
	$effect(() => {
		void id;
		room.reset();
	});
	providePlace({
		get trail() {
			return trail;
		},
		get filed() {
			const h = head.data;
			return (
				h && {
					id: h.id,
					workspaceId: h.workspaceId,
					title: h.title,
					projectId: h.project?.id,
					template: h.template,
					openNotes: h.openNoteCount
				}
			);
		}
	});
</script>

<svelte:head
	><title>{head.data ? `${head.data.title} · ${m.brand()}` : m.brand()}</title></svelte:head
>

{#if head.isLoading}
	<!-- loading: only the bar at the foot, until the kind is known -->
	<div class="grow"></div>
	<Bar {trail} loading />
{:else if code === 'artifact_not_found'}
	<!-- gone: it is in the trash, was never there, or is another workspace's; the body says so -->
	<div class="grow">
		<Empty role="status" class="py-12">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><Question aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.artifact_missing_title()}</EmptyTitle>
				<EmptyDescription>{m.artifact_missing_body()}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	</div>
	<Bar {trail} />
{:else if head.error}
	<!-- error: the tile could not be read; the body says so -->
	<div class="grow pt-6">
		<LoadError title={m.artifact_error_title()} description={errorText(code)} />
	</div>
	<Bar {trail} />
{:else if view}
	{#await view}
		<!-- loading the kind's screen: the bar already says what it is -->
		<div class="grow"></div>
		<Bar {trail} title={head.data.title} />
	{:then { default: View }}
		<!-- data: the kind's own screen, a fresh one per artifact, and the panel beside it -->
		<div class="with-panel">
			<div class="tile">
				{#key id}<View {id} />{/key}
			</div>
			{#if panel.view === 'comments'}
				<CommentsPanel {id} title={head.data.title} onclose={() => panel.show(null)} />
			{:else if panel.view === 'info'}
				<InfoPanel {id} project={head.data.project} onclose={() => panel.show(null)} />
			{:else if panel.view === 'history'}
				<HistoryPanel {id} onclose={() => panel.show(null)} />
			{/if}
		</div>
	{:catch}
		<!-- error: the kind's screen did not load (a lost connection, an update in between) -->
		<div class="grow pt-6"><LoadError title={m.artifact_error_title()} /></div>
		<Bar {trail} title={head.data.title} />
	{/await}
{:else}
	<!-- a kind this window does not know (an older window after an update): say so -->
	<div class="grow">
		<Empty role="status" class="py-12">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><Question aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.artifact_unknown_title()}</EmptyTitle>
				<EmptyDescription>{m.artifact_unknown_body()}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	</div>
	<Bar {trail} />
{/if}

<style>
	.with-panel {
		display: flex;
		flex: 1;
		min-height: 0;
		min-width: 0;
	}
	.tile {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
		min-height: 0;
	}
	/* Before the tile's own screen is there: what is said takes the room, so the bar is at the foot. */
	.grow {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
</style>
