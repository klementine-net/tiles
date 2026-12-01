<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { railLayout } from './rail-layout.js';
	import type { Anchor } from './selection.js';
	import type { Thread } from './threads.js';
	import { m } from '#lib/paraglide/messages.js';
	import { DRAFT, useRoom } from './room.svelte.js';
	import type { Note } from './note.js';
	import ThreadCard from './thread-card.svelte';

	/**
	 * The margin beside the paper: every thread at the height of its passage,
	 * the selected one exactly there, the others yielding around it (railLayout). Measured, not
	 * computed: the marks' boxes in the paper (a thread's top is its highest mark; a caret note has
	 * no mark and takes its block's top) and the cards' own heights, re-measured when the paper or
	 * a card changes size, when the fonts arrive, and when the threads change. A card moves to its
	 * place over the base duration; nothing moves on the first layout.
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

	function measure() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => {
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
			if (!settled) requestAnimationFrame(() => (settled = true));
		});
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

	// The threads or the new one changed: their marks are in the paper after this tick.
	$effect(() => {
		void threads;
		void draft;
		void tick().then(measure);
	});

	const items = $derived([
		...threads.map((t) => ({ key: t.root.id as string, anchorTop: tops[t.root.id] ?? 0 })),
		...(draft ? [{ key: DRAFT, anchorTop: tops[DRAFT] ?? 0 }] : [])
	]);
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
	aria-label={m.notes_label()}
>
	{#each threads as thread (thread.root.id)}
		<div
			class="slot"
			style:top="{layout.get(thread.root.id)?.top ?? 0}px"
			bind:offsetHeight={heights[thread.root.id]}
		>
			<ThreadCard {thread} {artifactId} />
		</div>
	{/each}
	{#if draft}
		<div
			class="slot"
			style:top="{layout.get(DRAFT)?.top ?? 0}px"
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
	}
	.rail[data-settled] .slot {
		transition: top var(--dur-base) var(--ease-settle);
	}
	@media (prefers-reduced-motion: reduce) {
		.rail[data-settled] .slot {
			transition: none;
		}
	}
</style>
