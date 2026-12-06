<script lang="ts">
	import { KIND_SHARED_VIEWS } from '#lib/kinds/shared-views.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { ActionWay } from '#lib/screen-actions.js';
	import SiteFoot from '../../components/site-foot.svelte';
	import DownloadKey from './_lib/components/download-key.svelte';
	import ReportDialog from './_lib/components/report-dialog.svelte';
	import TileStage from './_lib/components/tile-stage.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const tile = $derived(data.tile);
	const kind = $derived(KIND_SHARED_VIEWS[tile.kind]);
	// Counted in UTC, so the server and every browser say the same day.
	const day = (at: number) =>
		new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(at);
	const facts = $derived(
		m.shared_facts({
			kind: kind?.name() ?? '',
			day: day(tile.madeAt),
			end: day(tile.expiresAt)
		})
	);
	let ways = $state<ActionWay[] | null>([]);
</script>

<svelte:head>
	<title>{tile.title}</title>
	<!-- The card a chat makes of the link. -->
	<meta property="og:title" content={tile.title} />
	<meta property="og:description" content={m.shared_about({ kind: kind?.name() ?? '' })} />
	<meta property="og:site_name" content={m.brand()} />
	<meta property="og:url" content="{data.origin}/{tile.token}" />
	<meta name="robots" content="noindex, nofollow, noarchive" />
</svelte:head>

<!-- What whoever gets the link sees: the tile, and the key that saves it. -->
<div class="page" data-fills={kind?.fills}>
	<!-- On a phone the key stands under the words, on a row of its own: never beside them. -->
	<header
		class="flex items-center gap-4 px-5 py-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-3 print:px-0 print:pt-0"
		class:no-print={tile.kind === 'document'}
	>
		<div class="flex min-w-0 flex-1 flex-col">
			<!-- a document's paper carries the heading itself -->
			<svelte:element
				this={tile.kind === 'document' ? 'p' : 'h1'}
				class="truncate text-title font-semibold"
				title={tile.title}>{tile.title}</svelte:element
			>
			<p class="text-caption text-balance text-cream-ink-2">{facts}</p>
		</div>
		<div class="no-print flex flex-col">
			{#if ways}
				<DownloadKey href="/{tile.token}/file?download" {ways} file={kind?.file?.()} />
			{/if}
		</div>
	</header>
	<main class="stage">
		<TileStage {tile} offer={(theirs) => (ways = theirs)} />
	</main>
	<SiteFoot><ReportDialog token={tile.token} /></SiteFoot>
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}
	/* A sheet or a board scrolls by itself: the page around it stands still. */
	.page[data-fills] {
		height: 100dvh;
	}
	.stage {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
		padding: 0 20px;
	}
	.page[data-fills] .stage {
		padding: 0;
		border-block: 1px solid var(--line);
	}
	@media print {
		.page {
			display: block;
			min-height: 0;
		}
		.stage {
			display: block;
			padding: 0;
		}
	}
</style>
