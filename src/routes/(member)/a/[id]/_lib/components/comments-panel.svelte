<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { useConvexClient, useQuery } from 'convex-svelte';
	import ArrowUp from 'phosphor-svelte/lib/ArrowUp';
	import CaretRight from 'phosphor-svelte/lib/CaretRight';
	import ChatCircleText from 'phosphor-svelte/lib/ChatCircleText';
	import X from 'phosphor-svelte/lib/X';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import { Copier } from '#lib/clipboard.svelte.js';
	import type { Note } from '#lib/comments/note.js';
	import { useRoom } from '#lib/comments/room.svelte.js';
	import ThreadCard from '#lib/comments/thread-card.svelte';
	import { threadsOf, type Thread } from '#lib/comments/threads.js';
	import LoadError from '#lib/components/load-error.svelte';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { Button } from '#lib/registry/ui/button/index.js';
	import {
		Empty,
		EmptyDescription,
		EmptyHeader,
		EmptyMedia,
		EmptyTitle
	} from '#lib/registry/ui/empty/index.js';
	import { Skeleton } from '#lib/registry/ui/skeleton/index.js';
	import { Textarea } from '#lib/registry/ui/textarea/index.js';
	import PanelFrame from './panel-frame.svelte';

	/**
	 * The panel beside a tile, on its comments, the same for every kind: the threads the agent
	 * answered first (the person's turn), then the open ones, by their numbers, and the resolved
	 * ones folded away. Each thread says what it is on, and a press on that shows the thing (the
	 * slide, the shape) where the tile's screen can. While something waits for the agent, the
	 * sentence to say to it stands above the threads, since nothing can be pushed to an agent.
	 * At the foot the field for a new comment: on what is picked in the tile, or on the whole
	 * tile.
	 */
	let { id, title, onclose }: { id: string; title: string; onclose: () => void } = $props();

	const client = useConvexClient();
	const room = useRoom();
	const copier = new Copier();
	// With the panel gone, no thread is the selected one any more (its pin lets go), and no
	// comment is being written: what one was asked for is let go (a place's pin without a number).
	onDestroy(() => {
		room.select(null);
		room.settle();
	});
	const notes = useQuery(api.notes.list, () => ({ artifactId: id }));
	const artifactId = $derived(id as Id<'artifacts'>);

	// A thread whose thing is gone from the tile says so; one on a passage is the document's to
	// place, so here it only quotes its words.
	const threads = $derived(
		threadsOf<Note>(notes.data ?? [])
			.map((thread): Thread<Note> =>
				thread.root.on && !room.has(thread.root.on) ? { ...thread, detached: true } : thread
			)
			.sort((a, b) => (a.root.n ?? 0) - (b.root.n ?? 0))
	);
	const answered = $derived(threads.filter((t) => t.root.status === 'answered'));
	const open = $derived(threads.filter((t) => t.root.status === 'open'));
	const resolved = $derived(threads.filter((t) => t.root.status === 'resolved'));
	let unfolded = $state(false);
	// A resolved thread that is selected (its pin was pressed, it was just resolved here) shows.
	const showResolved = $derived(unfolded || resolved.some((t) => t.root.id === room.selected));

	/** What a thread is on, in words. */
	function about(note: Note): string {
		if (note.on) return room.name(note.on) || m.comment_on_whole();
		if (note.anchor?.exact) {
			const quote = note.anchor.exact;
			return m.comment_passage({ quote: quote.length > 60 ? `${quote.slice(0, 59)}…` : quote });
		}
		return m.comment_on_whole();
	}
	function show(note: Note) {
		room.select(note.id);
		if (note.on) room.show(note.on);
	}

	// The selected thread is in view (a pin in the tile was pressed).
	let list = $state<HTMLElement | null>(null);
	$effect(() => {
		const selected = room.selected;
		void threads.length;
		if (!selected || !list) return;
		void tick().then(() =>
			list
				?.querySelector(`[data-thread="${CSS.escape(selected)}"]`)
				?.scrollIntoView({ block: 'nearest' })
		);
	});

	// ── A new comment ───────────────────────────────────────────────────────────────────────────

	let text = $state('');
	let busy = $state(false);
	let failed = $state<string | null>(null);
	let field = $state<HTMLTextAreaElement | null>(null);
	const picked = $derived(room.picked);
	// Another thing was picked in the tile: the next comment is on that one again. (Not when
	// the panel opens: what a comment was just asked for stays.)
	let pointedBefore: string | undefined | null = null;
	$effect(() => {
		const now = room.pointed?.record;
		if (pointedBefore !== null && now !== pointedBefore) room.settle();
		pointedBefore = now;
	});

	// A comment was asked for from the tile's own tools: the field takes the focus.
	$effect(() => {
		if (!room.asking || !field) return;
		room.asking = false;
		field.focus();
	});

	async function send() {
		const words = text.trim();
		if (busy || !words) return;
		busy = true;
		failed = null;
		try {
			const on = picked ?? undefined;
			const made = await client.mutation(api.notes.add, { artifactId, on, text: words });
			text = '';
			room.settle();
			room.select(made);
		} catch (e) {
			// The words stay in the field, so the same key tries again.
			failed = errorText(codeOf(e));
		} finally {
			busy = false;
		}
	}
	function keydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
			event.preventDefault();
			void send();
		}
	}
</script>

{#snippet thread(one: Thread<Note>)}
	<li>
		<!-- what it is on: a press shows the thing in the tile, where the screen can -->
		{#if one.root.on || one.root.anchor}
			<button type="button" class="about" onclick={() => show(one.root)}>
				{about(one.root)}
			</button>
		{:else}
			<p class="about">{about(one.root)}</p>
		{/if}
		<ThreadCard thread={one} {artifactId} />
	</li>
{/snippet}

<PanelFrame title={m.notes_label()} closeLabel={m.comments_close()} {onclose}>
	{#if notes.isLoading}
		<!-- loading: two threads' geometry -->
		<div class="flex flex-col gap-5" aria-hidden="true">
			{#each [0, 1] as row (row)}
				<div class="flex flex-col gap-2">
					<Skeleton class="h-3 w-28" />
					<Skeleton class="h-4 w-48" />
					<Skeleton class="h-4 w-40" />
				</div>
			{/each}
		</div>
	{:else if notes.error}
		<!-- error: the comments could not be read; the tile itself is still there -->
		<LoadError title={m.notes_error_title()} description={errorText(codeOf(notes.error))} />
	{:else if threads.length === 0}
		<!-- empty: none yet; what a comment is for, and the field below starts the first -->
		<Empty role="status" class="py-8">
			<EmptyHeader>
				<EmptyMedia variant="icon" tint="cream"><ChatCircleText aria-hidden="true" /></EmptyMedia>
				<EmptyTitle>{m.comments_empty_title()}</EmptyTitle>
				<EmptyDescription>{m.comments_empty_body()}</EmptyDescription>
			</EmptyHeader>
		</Empty>
	{:else}
		<!-- data: the person's turn first, then what waits for the agent, then what is done -->
		<div class="threads" bind:this={list}>
			{#if open.length > 0}
				{@const words = m.comments_tell_words({ title })}
				<div class="tell">
					<p id="comments-tell">{m.comments_tell()}</p>
					<!-- one click into the sentence selects all of it, where the browser refuses to copy -->
					<p class="words">{words}</p>
					<Button
						size="xs"
						variant="secondary"
						class="self-start"
						aria-describedby="comments-tell"
						onclick={() => copier.copy(words)}
					>
						{copier.copied ? m.action_copied() : m.action_copy()}
					</Button>
					{#if copier.failed}
						<p role="alert">{m.copy_failed()}</p>
					{/if}
				</div>
			{/if}
			{#if answered.length + open.length > 0}
				<ul>
					{#each [...answered, ...open] as one (one.root.id)}{@render thread(one)}{/each}
				</ul>
			{/if}
			{#if resolved.length > 0}
				<Button
					variant="quiet"
					size="xs"
					class="fold self-start"
					aria-expanded={showResolved}
					onclick={() => (unfolded = !showResolved)}
				>
					<CaretRight aria-hidden="true" />{m.comments_resolved({ count: resolved.length })}
				</Button>
				{#if showResolved}
					<ul>
						{#each resolved as one (one.root.id)}{@render thread(one)}{/each}
					</ul>
				{/if}
			{/if}
		</div>
	{/if}
	{#snippet foot()}
		<form
			class="new"
			onsubmit={(event) => {
				event.preventDefault();
				void send();
			}}
		>
			<!-- what the comment will be on: the thing picked in the tile, or the whole tile -->
			<p class="on">
				<span class="sr-only">{m.comment_on_label()}</span>
				{#if picked}
					<span class="chip">
						<span class="truncate">{picked.about || picked.detail}</span>
						<button
							type="button"
							aria-label={m.comment_on_drop()}
							title={m.comment_on_drop()}
							onclick={() => room.letGo()}><X aria-hidden="true" /></button
						>
					</span>
				{:else}
					<span class="chip quiet">{m.comment_on_whole()}</span>
				{/if}
			</p>
			<div class="field">
				<Textarea
					bind:ref={field}
					bind:value={text}
					autogrow
					rows={1}
					class="max-h-40 min-h-10"
					aria-label={m.note_new_label()}
					placeholder={m.comment_field()}
					maxlength={16000}
					onkeydown={keydown}
				/>
				<Button
					type="submit"
					variant="primary"
					size="icon-sm"
					aria-label={m.comment_send()}
					disabled={!text.trim()}
					loading={busy}><ArrowUp aria-hidden="true" /></Button
				>
			</div>
			{#if failed}
				<!-- not sent: what happened; the words are still in the field -->
				<p class="text-caption text-danger-ink" role="alert">{failed}</p>
			{/if}
		</form>
	{/snippet}
</PanelFrame>

<style>
	.threads {
		display: flex;
		flex-direction: column;
		gap: 14px;
		margin: -8px -8px 0;
	}
	.tell {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 0 14px 4px;
		color: var(--cream-ink2);
		font-size: var(--text-caption);
	}
	.tell p {
		margin: 0;
	}
	.tell .words {
		padding: 8px 10px;
		border-radius: 10px;
		background: var(--cream-recess);
		color: var(--cream-ink);
		font-size: var(--text-label);
		line-height: 1.45;
		overflow-wrap: anywhere;
		user-select: all;
	}
	ul {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	/* What a thread is on, above it: a quiet line; a press shows the thing. */
	.about {
		display: block;
		max-width: 100%;
		margin: 0;
		padding: 0 14px 2px;
		overflow: hidden;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
		text-align: left;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	button.about {
		cursor: pointer;
	}
	button.about:hover {
		color: var(--cream-ink);
	}
	button.about:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
		border-radius: 6px;
	}
	.threads :global(.fold) {
		margin-left: 6px;
	}
	.threads :global(.fold svg) {
		transition: rotate var(--dur-quick) var(--ease-settle);
	}
	.threads :global(.fold[aria-expanded='true'] svg) {
		rotate: 90deg;
	}
	.new {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.on {
		display: flex;
		min-width: 0;
		margin: 0;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		max-width: 100%;
		height: 24px;
		padding: 0 4px 0 10px;
		border-radius: 9999px;
		background: var(--cream-strong);
		color: var(--cream-ink);
		font-size: var(--text-caption);
		font-weight: 600;
	}
	.chip.quiet {
		padding: 0 10px;
		background: none;
		box-shadow: inset 0 0 0 1px var(--cream-edge);
		color: var(--cream-ink2);
		font-weight: 400;
	}
	.chip button {
		flex: none;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		border-radius: 9999px;
		color: var(--cream-ink2);
		cursor: pointer;
	}
	.chip button:hover {
		color: var(--cream-ink);
	}
	.chip button:focus-visible {
		outline: 2px solid var(--focus-ring);
	}
	.chip button :global(svg) {
		width: 12px;
		height: 12px;
	}
	.field {
		display: flex;
		align-items: flex-end;
		gap: 8px;
	}
	.field :global(textarea) {
		flex: 1;
		min-width: 0;
	}
	@media (prefers-reduced-motion: reduce) {
		.threads :global(.fold svg) {
			transition: none;
		}
	}
</style>
