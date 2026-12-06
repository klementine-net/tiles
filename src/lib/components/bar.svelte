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
	 * The screen's bar, at the foot of the screen: the window's quiet line about the thing that is
	 * open. It says where the screen sits (the trail: Home, then its folder) and its name, then
	 * whatever the screen puts at the end: its state (who changed it last), who else is here, and
	 * what one does with the thing as a whole (download it, share it, its comments, its menu).
	 * What a screen is for (presenting a deck) is not in it: that stands with the screen's own
	 * tools at the top.
	 *
	 * It is 28px high and everything in it is one size, the smallest type there is: the places
	 * above are quiet links, the name is the ink, the state is quieter still, and what needs
	 * attention is said in ink and weight, never in a larger size. The keys at the end are glyphs
	 * without a shape (`variant="quiet" size="icon-sm"`, their names as hints), which the bar
	 * draws to fill its height: a large glyph in a small key, easy to hit. On a phone it is 40px with the Button's own sizes, where
	 * a finger has to hit it.
	 *
	 * The bar goes by its own width, not the window's (the rail and a panel beside the screen take
	 * theirs), measured in its own type size: when room runs out the state line goes first, then
	 * the name shortens, and in a narrow bar (a phone; a window with the rail and a panel open)
	 * the trail folds into one way back. Its keys never leave the window. Put the screen's content
	 * before it, in something that takes the room (`flex: 1`), so the bar is at the foot in every
	 * state.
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
		name,
		children
	}: {
		trail?: BarPlace[];
		title?: string;
		loading?: boolean;
		heading?: boolean;
		/** One quiet line of state before the actions; it gives way first when room runs out. */
		status?: Snippet;
		/** The name as something more than words (a tile's: its menu on a right-click). */
		name?: Snippet;
		children?: Snippet;
	} = $props();

	const back = $derived(trail.at(-1));
</script>

<footer class="bar">
	{#if back}
		<!-- a phone: the trail folds into the way back -->
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes resolve() -->
		<a class="back" href={back.href}
			><CaretLeft size={16} aria-hidden="true" /><span>{back.label}</span></a
		>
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
				<BreadcrumbItem><Skeleton class="h-3 w-32" /></BreadcrumbItem>
			{:else if title}
				<BreadcrumbItem class="name">
					<BreadcrumbPage>
						{#if heading}<h1>
								{#if name}{@render name()}{:else}{title}{/if}
							</h1>{:else if name}{@render name()}{:else}{title}{/if}
					</BreadcrumbPage>
				</BreadcrumbItem>
			{/if}
		</BreadcrumbList>
	</Breadcrumb>
	{#if status}<div class="state">{@render status()}</div>{/if}
	{#if children}<div class="end">{@render children()}</div>{/if}
</footer>

<style>
	/* Slim, its line above it, nothing under it. One type size for everything in it. */
	.bar {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 28px;
		flex: none;
		padding: 0 8px 0 12px;
		border-top: 1px solid var(--cream-edge);
		min-width: 0;
		font-size: var(--text-caption);
		line-height: var(--text-caption--line-height);
		letter-spacing: var(--text-caption--letter-spacing);
		/* A key's hit area is larger than the key: it ends at the bar's edge, so it takes no press
		   from what stands right above the bar (a sheet's last row, a board's lower edge). */
		overflow-y: clip;
		/* What stands in it asks how wide the bar is, not the window: the rail beside it can be
		   any width. The widths below are in the bar's own type size (`em`), so a bar set larger
		   (a phone's) folds at a width that is as much larger. */
		container: bar / inline-size;
	}
	/* The trail is the bar's size, not the Breadcrumb's own. */
	.bar :global([data-slot='breadcrumb-list']) {
		font-size: inherit;
		line-height: inherit;
		letter-spacing: inherit;
	}
	/* Wider than a phone, everything in it is drawn for a bar this low: keys 24px (a glyph alone,
	   or a glyph with a count), glyphs 18px, so little room around them, faces 21px. A key that opens a menu or has a hint is
	   still a Button, under another `data-slot`: hence by its size. (A phone keeps the parts' own
	   sizes: a finger has to hit them.) */
	@media (width > 640px) {
		.bar :global(button[data-size='xs']) {
			height: 24px;
			padding-inline: 6px;
			font-size: inherit;
			letter-spacing: inherit;
		}
		.bar :global(button[data-size='icon-sm']) {
			width: 24px;
			height: 24px;
		}
		.bar :global(button svg) {
			width: 18px;
			height: 18px;
		}
		.bar :global([data-slot='breadcrumb-separator'] svg) {
			width: 12px;
			height: 12px;
		}
		/* The faces are the design system's smallest (24px), drawn at seven eighths. */
		.bar :global([data-slot='avatar-group']) {
			zoom: 0.875;
		}
		/* A focus ring stands closer than elsewhere, so all of it is inside the bar: on a key it
		   sits on the key's edge, on a link a pixel off the words. */
		.bar :global(button:focus-visible) {
			outline-offset: -1px;
		}
		.bar :global(a:focus-visible) {
			outline-offset: 1px;
		}
	}
	/* The trail has its full width up to most of the bar; past that, and where the keys leave it
	   less, a long name ends in an ellipsis. The keys never give way: they stay in the window. */
	.bar :global(.trail) {
		flex: 0 1 auto;
		max-width: 60%;
		min-width: 0;
		overflow-x: clip;
		/* Room inside the cut for a link's focus ring (4px), taken back outside it. */
		padding-inline: 4px;
		margin-inline: -4px;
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
		letter-spacing: inherit;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* The state line gives way when room runs out; the name and the actions keep theirs. Both it
	   and the trail may shrink, and a browser shares what is missing by these weights: so its
	   weight is one that leaves the trail not a fraction of a pixel to give (that fraction would
	   already cut the name's last letters) for as long as any of the line is left. */
	.state {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 8px;
		flex: 0 1000000 auto;
		min-width: 0;
		color: var(--cream-ink3);
		white-space: nowrap;
	}
	/* The keys stand close: a glyph has its own room to both sides. */
	.end {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 4px;
		flex: none;
	}
	.state + .end {
		margin-left: 0;
	}
	/* What needs attention (not saved, waiting: `data-attention`) never gives way. It is the
	   bar's size like everything else; its ink and weight say that it matters. */
	.state:has(:global([data-attention])) {
		flex-shrink: 0;
	}
	/* A bar too narrow for it keeps the name and the actions; a quiet line steps aside entirely. */
	@container bar (width < 48em) {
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
		min-width: 0;
		color: var(--cream-ink3);
		text-decoration: none;
		white-space: nowrap;
	}
	.back:hover {
		color: var(--cream-ink);
	}
	/* The caret keeps its size when the words beside it shorten. */
	.back :global(svg) {
		flex: none;
	}
	/* In a bar narrower still (a phone; a window with the rail and a panel open) there is no room
	   for the places above: the way back replaces the trail. */
	@container bar (width < 38em) {
		/* The keys keep their room. Of what they leave, the name comes first, as in a phone's own
		   bars: the way back shortens to little more than its caret before the name loses a letter. */
		.back {
			display: flex;
			flex: 0 1000000 auto;
			min-width: 2.25rem;
		}
		.back span {
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.bar :global(.place) {
			display: none;
		}
		/* Then the name itself shortens, down to nothing. */
		.bar :global(.trail) {
			flex: 0 1 auto;
			max-width: none;
			overflow: hidden;
		}
		.bar :global(.name) {
			min-width: 0;
		}
		.end,
		.state + .end {
			margin-left: auto;
		}
	}
	@media (max-width: 640px) {
		/* A finger has to hit it: on a phone the bar is higher, in the small Button's type size,
		   and its keys keep their full size. */
		.bar {
			height: 40px;
			padding: 0 12px;
			gap: 8px;
			font-size: var(--text-tab);
			line-height: var(--text-tab--line-height);
			letter-spacing: 0;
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
