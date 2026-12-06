<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { railLayout } from './rail-layout.js';
	import type { Anchor } from './selection.js';
	import type { Thread } from '#lib/comments/threads.js';
	import { m } from '#lib/paraglide/messages.js';
	import { DRAFT, useRoom } from '#lib/comments/room.svelte.js';
	import type { PassageNote as Note } from '#lib/comments/note.js';
	import ThreadCard from '#lib/comments/thread-card.svelte';

	/**
	 * The margin beside the paper: every thread at the height of its passage,
	 * the selected one exactly there, the others yielding around it (railLayout). Measured, not
	 * computed: the marks' boxes in the paper (a thread's top is its highest mark; a caret note has
	 * no mark and takes its block's top) and the cards' own heights, re-measured when the paper or
	 * a card changes size, when the fonts arrive, and when the threads change. A card is drawn once
	 * its passage's height is known, at its place; from then on it moves over the base duration.
	 */
	let {
		paper,
		threads,
		draft,
		artifactId
	}: {
		/** The paper element the marks live in. */
		paper: HTMLElement;
		threads: Thread<Note>[];
		draft: Anchor | null;
		artifactId: Id<'artifacts'>;
	} = $props();

	const room = useRoom();
	let rail = $state<HTMLElement | null>(null);
	let tops = $state<Record<string, number>>({});
	let heights = $state<Record<string, number>>({});
	let settled = $state(false);
	let frame = 0;

	function read() {
		if (!rail) return;
		const base = rail.getBoundingClientRect().top;
		const next: Record<string, number> = {};
		for (const mark of paper.querySelectorAll<HTMLElement>('mark[data-notes]')) {
			const top = mark.getBoundingClientRect().top - base;
			for (const id of mark.dataset.notes!.split(' ')) next[id] = Math.min(next[id] ?? top, top);
		}
		// A thread without a mark (a caret note) sits at its block: the paper's (`data-block`) or,
		// while writing, the editor's (`data-block-id`).
		const fallback = (blockId: string) => {
			const id = CSS.escape(blockId);
			const block = paper.querySelector(`[data-block="${id}"], [data-block-id="${id}"]`);
			return (block?.getBoundingClientRect().top ?? base) - base;
		};
		for (const t of threads) next[t.root.id] ??= fallback(t.root.anchor.blockId);
		if (draft) next[DRAFT] ??= fallback(draft.blockId);
		tops = next;
		// Two frames on: the cards' own heights arrive within the first one.
		if (!settled) requestAnimationFrame(() => requestAnimationFrame(() => (settled = true)));
	}
	/** What changes size can do so many times in a frame: one reading for all of them. */
	function measure() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(read);
	}

	onMount(() => {
		const ro = new ResizeObserver(measure);
		ro.observe(paper);
		window.addEventListener('resize', measure);
		void document.fonts?.ready.then(measure);
		return () => {
			ro.disconnect();
			window.removeEventListener('resize', measure);
			cancelAnimationFrame(frame);
		};
	});

	// The threads or the new one changed. Read before the next frame, so a new card is where it
	// belongs on its first one, and again in it, for a mark that reaches the paper a moment later.
	$effect(() => {
		void threads;
		void draft;
		void tick().then(() => {
			read();
			measure();
		});
	});

	// Only what has been measured: one more at 0 would push the others down until it has.
	const items = $derived(
		[...threads.map((t) => t.root.id as string), ...(draft ? [DRAFT] : [])]
			.filter((key) => key in tops)
			.map((key) => ({ key, anchorTop: tops[key] }))
	);
	const layout = $derived(
		new Map(railLayout(items, heights, room.selected).map((l) => [l.key, l]))
	);
	const height = $derived(Math.max(0, ...[...layout.values()].map((l) => l.bottom)) + 24);
</script>

<aside
	bind:this={rail}
	class="rail"
	data-settled={settled || undefined}
	style:min-height="{height}px"
	aria-label={m.notes_margin()}
>
	{#each threads as thread (thread.root.id)}
		{@const place = layout.get(thread.root.id)}
		{#if place}
			<div
				class="slot"
				style:transform="translateY({Math.round(place.top)}px)"
				bind:offsetHeight={heights[thread.root.id]}
			>
				<ThreadCard {thread} {artifactId} />
			</div>
		{/if}
	{/each}
	{#if draft && layout.has(DRAFT)}
		<div
			class="slot"
			style:transform="translateY({Math.round(layout.get(DRAFT)!.top)}px)"
			bind:offsetHeight={heights[DRAFT]}
		>
			<ThreadCard {draft} {artifactId} />
		</div>
	{/if}
</aside>

<style>
	.rail {
		position: relative;
		min-width: 0;
	}
	.slot {
		position: absolute;
		inset-inline: 0;
		top: 0;
	}
	.rail[data-settled] .slot {
		transition: transform var(--dur-base) var(--ease-settle);
	}
	@media (prefers-reduced-motion: reduce) {
		.rail[data-settled] .slot {
			transition: none;
		}
	}
</style>
