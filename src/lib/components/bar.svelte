<script lang="ts" module>
	/** A place above the screen, as a link. */
	export type BarPlace = { href: string; label: string };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import CaretLeft from 'phosphor-svelte/lib/CaretLeft';
	import { m } from '#lib/paraglide/messages.js';
	import {
		Breadcrumb,
		BreadcrumbItem,
		BreadcrumbLink,
		BreadcrumbList,
		BreadcrumbPage,
		BreadcrumbSeparator
	} from '#lib/registry/ui/breadcrumb/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';

	/**
	 * The screen's bar, slim (40px) at the foot of the screen, in one type size, the small
	 * Button's: where the screen sits (the trail: Home, then its project) and its name, then
	 * whatever the screen puts at the end (its state, who else is here, what one does with the
	 * thing as a whole). The screen itself begins at the top, with at most its own tools above
	 * it; nothing of the bar stands there. The places above are quiet links;
	 * the name is the ink. On a phone, where the rail is hidden, the trail folds into one way
	 * back. Put the screen's content before it, in something that takes the room (`flex: 1`),
	 * so the bar is at the foot in every state.
	 *
	 * - `loading`: the subject is on its way; a placeholder stands where the name goes.
	 * - No `title` and not loading: a screen with nothing to name (missing, broken); its body
	 *   says what happened, the bar only shows the way back.
	 * - `heading={false}`: the screen's own content carries the heading (a document's paper, a
	 *   project's name at the top of its list), so the name here is not a second `h1`.
	 */
	let {
		trail = [],
		title,
		loading = false,
		heading = true,
		status,
		children
	}: {
		trail?: BarPlace[];
		title?: string;
		loading?: boolean;
		heading?: boolean;
		/** One quiet line of state before the actions; it gives way first when room runs out. */
		status?: Snippet;
		children?: Snippet;
	} = $props();

	const back = $derived(trail.at(-1));
</script>

<footer class="bar">
	{#if back}
		<!-- a phone: the trail folds into the way back -->
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes resolve() -->
		<a class="back" href={back.href}><CaretLeft size={16} aria-hidden="true" />{back.label}</a>
	{/if}
	<Breadcrumb aria-label={m.bar_trail()} class="trail">
		<BreadcrumbList class="flex-nowrap">
			{#each trail as place (place.href)}
				<BreadcrumbItem class="place">
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes resolve() -->
					<BreadcrumbLink href={place.href}>{place.label}</BreadcrumbLink>
				</BreadcrumbItem>
				{#if loading || title}<BreadcrumbSeparator class="place" />{/if}
			{/each}
			{#if loading}
				<BreadcrumbItem><Skeleton class="h-4 w-40" /></BreadcrumbItem>
			{:else if title}
				<BreadcrumbItem class="name">
					<BreadcrumbPage>
						{#if heading}<h1>{title}</h1>{:else}{title}{/if}
					</BreadcrumbPage>
				</BreadcrumbItem>
			{/if}
		</BreadcrumbList>
	</Breadcrumb>
	{#if status}<div class="state">{@render status()}</div>{/if}
	{#if children}<div class="end">{@render children()}</div>{/if}
</footer>

<style>
	/* Slim, its line above it, nothing under it. */
	.bar {
		display: flex;
		align-items: center;
		gap: 12px;
		height: 40px;
		flex: none;
		padding: 0 12px 0 16px;
		border-top: 1px solid var(--cream-edge);
		min-width: 0;
		font-size: var(--text-tab);
	}
	/* The trail keeps its full width (a fraction of a pixel less would cut the name's last
	   letters) up to most of the bar; past that, a long name ends in an ellipsis. */
	.bar :global(.trail) {
		flex: none;
		max-width: 60%;
		min-width: 0;
	}
	/* The places above keep their width and never run into the name: a long one (a project's
	   name) ends in an ellipsis at a fixed width. They do not shrink with the trail, because a
	   fraction of a pixel less would already cut „Home“. The name takes what is left, down to
	   a few letters. */
	.bar :global(li.place) {
		flex: none;
	}
	.bar :global(li.place[data-slot='breadcrumb-item']) {
		max-width: 12rem;
	}
	.bar :global(li.place[data-slot='breadcrumb-item'] a) {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.bar :global(.name) {
		min-width: 3ch;
	}
	/* The name: the trail's own size, never a second display line. */
	.bar h1 {
		font: inherit;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* The state line gives way when room runs out; the name and the actions keep theirs. */
	.state {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 8px;
		flex: 0 100 auto;
		min-width: 0;
		color: var(--cream-ink3);
		white-space: nowrap;
	}
	.end {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 12px;
		flex: none;
	}
	.state + .end {
		margin-left: 0;
	}
	/* What needs attention (not saved, waiting: `data-attention`) never gives way. */
	.state:has(:global([data-attention])) {
		flex-shrink: 0;
	}
	/* A narrow window keeps the name and the actions; a quiet line steps aside entirely. */
	@media (max-width: 900px) {
		.state:not(:has(:global([data-attention]))) {
			display: none;
		}
		.state + .end {
			margin-left: auto;
		}
	}
	.back {
		display: none;
		align-items: center;
		gap: 2px;
		color: var(--cream-ink3);
		text-decoration: none;
		white-space: nowrap;
	}
	.back:hover {
		color: var(--cream-ink);
	}
	/* On a phone the rail is hidden: the way back replaces the trail, the name keeps the room. */
	@media (max-width: 640px) {
		.bar {
			padding: 0 12px;
		}
		.back {
			display: flex;
		}
		.bar :global(.place) {
			display: none;
		}
		/* No room to spare: the name takes what the actions leave, and shortens. */
		.bar :global(.trail) {
			flex: 1 1 0;
			max-width: none;
		}
		.end,
		.state + .end {
			margin-left: auto;
		}
		/* Something that needs attention gets a line of its own under the name and the actions. */
		.bar:has(:global([data-attention])) {
			flex-wrap: wrap;
			height: auto;
			min-height: 40px;
			padding-block: 8px;
			row-gap: 4px;
		}
		.state:has(:global([data-attention])) {
			order: 3;
			flex: 1 0 100%;
			margin-left: 0;
			white-space: normal;
		}
	}
</style>
