<script lang="ts">
	import { untrack } from 'svelte';
	import { useQuery } from 'convex-svelte';
	import { Store } from '@klementine/svelte-draw/core';
	import { api } from '#convex/_generated/api.js';
	import type { Id } from '#convex/_generated/dataModel.js';
	import LoadError from '#lib/components/load-error.svelte';
	import LiveFrame from '#lib/live/frame.svelte';
	import TileAction from '#lib/live/tile-action.svelte';
	import { useLive } from '#lib/live/use-live.svelte.js';
	import { codeOf, errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { bringPictures } from '#lib/pictures/files.js';
	import { usePictureSrc } from '#lib/pictures/src.js';
	import { usePictures } from '#lib/pictures/use-pictures.js';
	import { ScrollArea } from '#lib/registry/ui/scroll-area/index.js';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import { documentFile } from './serialize.ts';
	import { createShortcuts } from '#lib/shell/shortcuts.svelte.js';
	import type { Editor as TipTap } from '@tiptap/core';
	import { relocate } from './anchors.ts';
	import BlockEditor from './block-editor.svelte';
	import FormatBar from './format-bar.svelte';
	import {
		bindLiveDocument,
		blockIds,
		notePassages,
		peerCarets,
		selectedRange,
		takenBlocks
	} from './live-editor.ts';
	import { segment, type MarkNote } from './segments.ts';
	import { hueOf } from '#lib/live/presence.svelte.js';
	import { blocksToProse, type ProseNode } from './prose.ts';
	import type { PassageNote as Note } from '#lib/comments/note.js';
	import { placedBlocks, type BlockRecord } from './records.ts';
	import { DRAFT, useRoom } from '#lib/comments/room.svelte.js';
	import { pictureNode, putPictures } from './picture-node.ts';
	import { pictureWords } from './picture-words.js';
	import { passageOf } from './selection.js';
	import { documentSync } from './sync-rules.ts';
	import { threadsOf, type Thread } from '#lib/comments/threads.js';
	import NoteRail from './note-rail.svelte';
	import ThreadCard from '#lib/comments/thread-card.svelte';

	/**
	 * One document as a review room: the paper reads down in the
	 * middle, its threads stand in the margin beside it at the height of their passages, and paper
	 * and margin scroll together inside one scroll area (so a thread never drifts from its
	 * passage). Below the width the margin needs, the threads follow the paper as a list.
	 *
	 * The paper is the editor: click into a paragraph and write, there is no mode to enter. Select
	 * words and the tools in the tile's head offer „Add note“ (or ⌘⌥M); the thread starts in the margin.
	 * The document is live: one record per block, read and written through the shared live layer
	 * (the frame shows the save state). What someone else changes (a colleague, an agent) comes
	 * into the editor where it belongs, others' carets show where they are, and a note finds its
	 * passage again when the words around it moved (anchors.ts).
	 */
	let { id }: { id: string } = $props();

	const room = useRoom();
	const store = new Store<BlockRecord>();
	let changes = $state(0);
	$effect(() => store.listen(() => changes++));
	const blocks = $derived.by(() => {
		void changes;
		return placedBlocks(store.snapshot());
	});
	const live = useLive(() => id, { store, ...documentSync });
	const notes = useQuery(api.notes.list, () => ({ artifactId: id }));

	// Each thread at its passage as the text is now, in reading order; a thread whose passage is
	// gone is detached and goes last.
	const threads = $derived.by(() => {
		const byId = new Map(blocks.map((b, i) => [b.id, { block: b, index: i }]));
		// The margin shows the threads on a passage; one on the whole document is the panel's.
		const onPassages = (notes.data ?? []).flatMap((note): Note[] =>
			note.anchor ? [{ ...note, anchor: note.anchor }] : []
		);
		return threadsOf<Note>(onPassages)
			.map((thread) => {
				const found = byId.get(thread.root.anchor.blockId);
				const at = relocate(thread.root.anchor, found?.block);
				const placed: Thread<Note> = at
					? { ...thread, root: { ...thread.root, anchor: { ...thread.root.anchor, ...at } } }
					: { ...thread, detached: true };
				return { thread: placed, index: at ? (found?.index ?? 1e9) : 1e9 };
			})
			.sort(
				(a, b) =>
					a.index - b.index ||
					a.thread.root.anchor.start - b.thread.root.anchor.start ||
					a.thread.root.createdAt - b.thread.root.createdAt
			)
			.map(({ thread }) => thread);
	});
	const open = $derived(threads.filter((t) => t.root.state === 'open').length);
	const marks = $derived<MarkNote[]>([
		...threads
			.filter((t) => !t.detached)
			.map((t) => ({
				id: t.root.id,
				blockId: t.root.anchor.blockId,
				start: t.root.anchor.start,
				end: t.root.anchor.end,
				createdAt: t.root.createdAt,
				resolved: t.root.state === 'resolved'
			})),
		...(room.draft
			? [
					{
						id: DRAFT,
						blockId: room.draft.blockId,
						start: room.draft.start,
						end: room.draft.end,
						createdAt: Date.now()
					}
				]
			: [])
	]);
	const hasMargin = $derived(threads.length > 0 || room.draft !== null);

	// The paper is the editor: click into a paragraph and write, no mode to enter. What the
	// person types is saved as they type (the frame shows it); what others change comes into the
	// editor where it belongs. It starts with the document as it is when it has loaded.
	let start = $state.raw<ProseNode | null>(null);
	$effect(() => {
		if (live.loaded && !start) start = untrack(() => blocksToProse(blocks));
	});
	let editor = $state<TipTap | null>(null);
	const taken = takenBlocks();
	const carets = peerCarets();
	const passages = notePassages();
	const pictures = usePictures(() => live.head?.workspaceId);
	const src = usePictureSrc();
	const picturing = { src, words: pictureWords(), add: pictures.add, failed: pictures.failed };
	const extensions = [
		blockIds(),
		taken.extension,
		carets.extension,
		passages.extension,
		pictureNode(picturing)
	];
	/** The person chooses files; they go in where the caret was. */
	async function addPictures() {
		const bound = editor;
		if (!bound) return;
		const at = bound.state.selection.to;
		const files = await pictures.choose();
		if (files.length === 0 || bound.isDestroyed) return;
		bound.commands.focus();
		await putPictures(bound.view, files, picturing, at);
	}

	$effect(() => {
		if (!editor) return;
		const bound = editor;
		// Binding may bring a change in (the editor's state moves); only the editor rebinds it.
		return untrack(() =>
			bindLiveDocument(bound, store, {
				writing: (blockId) => live.presence.setAt(blockId),
				caret: (caret) => live.presence.setCaret(caret)
			})
		);
	});

	// Others writing in a block: the editor shows their name there and keeps it for them. A block
	// this person is writing in stays theirs (two who start in the same instant both go on).
	$effect(() => {
		const mine = live.presence.at;
		const names = Object.fromEntries(
			live.presence.people.flatMap((person) =>
				person.at && person.at !== mine
					? [[person.at, { label: m.presence_writing({ name: person.name }), hue: hueOf(person) }]]
					: []
			)
		);
		// The editor's own state moves with the change; this effect does not follow it.
		untrack(() => taken.set(names));
	});

	// The others' carets, each in the person's hue; the tab says so while they are writing.
	$effect(() => {
		const next = live.presence.people.flatMap((person) =>
			person.caret
				? [
						{
							id: person.userId,
							label:
								person.at === person.caret.block
									? m.presence_writing({ name: person.name })
									: person.name,
							hue: hueOf(person),
							writing: person.at === person.caret.block,
							block: person.caret.block,
							offset: person.caret.offset
						}
					]
				: []
		);
		untrack(() => carets.set(next));
	});

	// The notes' passages, marked in the editor as on the paper (lit while their thread is
	// hovered or selected, underlined once resolved).
	$effect(() => {
		const active = [room.hovered, room.selected];
		const byBlock: Record<string, MarkNote[]> = {};
		for (const note of marks) (byBlock[note.blockId] ??= []).push(note);
		const resolved = new Set(marks.filter((n) => n.resolved).map((n) => n.id));
		const next = blocks.flatMap((block) =>
			byBlock[block.id]
				? segment(block, byBlock[block.id])
						.filter((piece) => piece.hl.length > 0)
						.map((piece) => ({
							block: block.id,
							start: piece.off,
							end: piece.off + piece.text.length,
							ids: piece.hl,
							active: piece.hl.some((id) => active.includes(id)),
							resolved: piece.hl.every((id) => resolved.has(id))
						}))
				: []
		);
		untrack(() => passages.set(next));
	});

	// Words selected in the editor are the passage Add note (and ⌘⌥M) starts a note on.
	$effect(() => {
		if (!editor) return;
		const bound = editor;
		const read = () => {
			const range = selectedRange(bound);
			const block = range && blocks.find((b) => b.id === range.block);
			const anchor = range && block ? passageOf(block, range.start, range.end) : null;
			room.pending = anchor && range ? { anchor, rect: range.rect } : null;
		};
		bound.on('selectionUpdate', read);
		return () => {
			bound.off('selectionUpdate', read);
			room.pending = null;
		};
	});

	/** The newest thread on the passage under the pointer, if any. */
	const markAt = (e: Event) => {
		const ids = (e.target as Element | null)
			?.closest<HTMLElement>('mark[data-notes]')
			?.dataset.notes?.split(' ');
		return ids?.[ids.length - 1] ?? null;
	};
	const hoverMark = (e: MouseEvent) => (room.hovered = e.type === 'mouseover' ? markAt(e) : null);
	function pickMark(e: MouseEvent) {
		const id = markAt(e);
		if (id) room.select(id);
	}

	// The margin needs the paper (46.5rem), the gap (2rem), the rail (19rem) and the padding.
	let width = $state(0);
	const wide = $derived(width >= 1120);

	let paper = $state<HTMLElement | null>(null);

	/** Starts a note on the words selected in the editor. */
	const addNote = () => room.pending && room.startDraft(room.pending.anchor);

	// ⌘⌥M starts a note on the selection; Esc lets go of the selected thread.
	createShortcuts(() => [
		{
			keys: 'Mod+Alt+M',
			label: m.shortcut_add_note(),
			run: addNote
		},
		{ keys: 'Escape', label: m.shortcut_deselect(), hidden: true, run: () => room.select(null) }
	]);

	// A press on nothing in particular lets go of the selected thread.
	function onpointerdown(e: PointerEvent) {
		const t = e.target as Element | null;
		if (t?.closest('[data-thread], mark[data-notes], [role="dialog"], [data-slot="toolbar"]'))
			return;
		if (room.selected !== DRAFT) room.select(null);
	}

	const openLine = $derived(
		open === 0
			? m.notes_open_none()
			: open === 1
				? m.notes_open_one()
				: m.notes_open_other({ count: open })
	);
	const artifactId = $derived(live.head?.id as Id<'artifacts'> | undefined);

	/** The document as Markdown, as it is on this screen right now: its title as the first heading. */
	async function download() {
		const title = live.head?.title ?? m.kind_document();
		const now = blocks;
		const files = await bringPictures(JSON.stringify(now), src);
		downloadFile(
			`${fileName(title, 'document')}.md`,
			documentFile(title, now, files),
			'text/markdown'
		);
	}
</script>

<LiveFrame
	{live}
	errorTitle={m.artifact_error_title()}
	contentErrorTitle={m.doc_blocks_error_title()}
	heading={false}
>
	{#snippet tools()}
		<!-- the paper's tools, flat in the tile's head -->
		<FormatBar
			{editor}
			canNote={!!room.pending}
			onnote={addNote}
			onpicture={() => void addPictures()}
		/>
	{/snippet}
	{#snippet actions()}
		<TileAction
			id="download"
			label={m.action_download()}
			icon={DownloadSimple}
			onselect={() => void download()}
			disabled={!live.loaded}
		/>
	{/snippet}
	<div class="room">
		<ScrollArea class="h-full">
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div class="stage" bind:clientWidth={width} {onpointerdown}>
				<div class="spread" data-margin={(wide && hasMargin) || undefined}>
					<div class="paper" bind:this={paper}>
						<header class="paper-head">
							<h1>{live.head?.title}</h1>
							<p class="meta">{openLine}</p>
							{#if live.head?.context}<p class="ask">{live.head.context}</p>{/if}
							{#if blocks.length === 0}
								<!-- empty: nothing written yet; the editor's placeholder says how it fills -->
							{:else if !notes.isLoading && threads.length === 0 && !room.draft}
								<!-- no notes yet; say how one starts -->
								<p class="hint">{m.notes_hint()}</p>
							{/if}
						</header>
						<!-- the paper is the editor; the notes are marked in it and stand beside it -->
						{#if start}
							<!-- svelte-ignore a11y_click_events_have_key_events, a11y_mouse_events_have_key_events -->
							<div onmouseover={hoverMark} onmouseout={hoverMark} onclick={pickMark}>
								<BlockEditor
									value={start}
									bind:editor
									{extensions}
									onpicture={() => void addPictures()}
									placeholder={m.doc_writer_placeholder()}
									aria-label={m.doc_writer_label()}
									contentClass="min-h-64"
								/>
							</div>
						{/if}
					</div>
					{#if notes.error}
						<!-- error: the notes could not be read; the paper still stands -->
						<div class="margin-error">
							<LoadError
								title={m.notes_error_title()}
								description={errorText(codeOf(notes.error))}
							/>
						</div>
					{:else if artifactId && wide && hasMargin && paper}
						<NoteRail {paper} {threads} draft={room.draft} {artifactId} />
					{:else if artifactId && !wide && hasMargin}
						<!-- narrow: the threads follow the paper, in reading order -->
						<section class="list" aria-label={m.notes_margin()}>
							{#if room.draft}<ThreadCard draft={room.draft} {artifactId} />{/if}
							{#each threads as thread (thread.root.id)}
								<ThreadCard {thread} {artifactId} />
							{/each}
						</section>
					{/if}
				</div>
			</div>
		</ScrollArea>
	</div>
</LiveFrame>

<style>
	/* The frame's body is the room; paper and margin scroll inside it. */
	.room {
		position: absolute;
		inset: 0;
	}
	.stage {
		padding: 28px 30px 96px;
	}
	/* The paper in the middle; with threads (and room), the margin opens beside it. */
	.spread {
		display: grid;
		grid-template-columns: minmax(0, 46.5rem);
		justify-content: center;
		align-items: start;
		gap: 1.5rem;
	}
	.spread[data-margin] {
		grid-template-columns: minmax(0, 46.5rem) 19rem;
		column-gap: 2rem;
	}
	/* The paper is the view's own ground: no card, no edge. Its room at the sides stays, so a line is as long as it was. */
	.paper {
		padding: 20px 56px 64px;
		min-width: 0;
	}
	.paper-head {
		margin-bottom: 28px;
	}
	.paper-head h1 {
		font-weight: 600;
		font-size: 2rem;
		letter-spacing: -0.04em;
		line-height: 1.1;
		margin: 0;
		/* A title without a space (a long compound, an address) breaks instead of leaving the paper. */
		overflow-wrap: anywhere;
	}
	.meta {
		margin: 8px 0 0;
		color: var(--cream-ink3);
		font-size: var(--text-caption);
	}
	/* What the agent asks the reviewers: the theme's info wash, so it never reads as a note's
	   passage (those are butter). */
	.ask {
		margin: 20px 0 0;
		padding: 12px 16px;
		border-radius: 12px;
		background: var(--sky-surface);
		color: var(--sky-ink);
		font-size: var(--text-tab);
	}
	.hint {
		margin: 16px 0 0;
		color: var(--cream-ink3);
		font-size: var(--text-label);
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	@media (max-width: 640px) {
		.stage {
			padding: 12px 12px 64px;
		}
		.paper {
			padding: 28px 22px 40px;
		}
	}
	/* A block someone else is writing in: their hue's wash (their caret's tab says who); typing
	   does not go in. */
	.room :global(.block-taken) {
		position: relative;
		border-radius: 6px;
		background: var(--taken-wash, var(--sky-surface));
		box-shadow: 0 0 0 4px var(--taken-wash, var(--sky-surface));
		caret-color: transparent;
	}
	/* The notes' passages: the butter wash, stronger while
	   their thread is hovered or selected, a dotted underline once all of them are resolved. */
	.room :global(.ProseMirror mark[data-notes]) {
		color: inherit;
		background: var(--butter-surface);
		border-radius: 2px;
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
		transition: background-color var(--dur-quick) ease;
	}
	.room :global(.ProseMirror mark[data-notes][data-active]) {
		background: var(--butter-strong);
	}
	.room :global(.ProseMirror mark[data-notes][data-resolved]:not([data-active])) {
		background: none;
		text-decoration: underline dotted;
		text-decoration-color: var(--cream-ink3);
		text-underline-offset: 0.2em;
	}
	/* Someone else's caret: a thin line in their ink, their name on a tab above it (shown when it
	   moved, kept while they write). It takes no room in the line, so the text never moves. */
	.room :global(.peer-caret) {
		position: relative;
		display: inline-block;
		width: 0;
		height: 1.25em;
		margin-inline: -1px;
		border-left: 2px solid var(--peer-ink);
		vertical-align: text-bottom;
		pointer-events: none;
	}
	.room :global(.peer-caret-name) {
		position: absolute;
		bottom: 100%;
		left: -2px;
		padding: 0 6px;
		border-radius: 6px 6px 6px 0;
		background: var(--peer-wash);
		color: var(--peer-ink);
		font-size: var(--text-caption);
		font-weight: 500;
		letter-spacing: normal;
		line-height: 1.5;
		white-space: nowrap;
		user-select: none;
		animation: peer-caret-name 4.6s ease-in forwards;
	}
	.room :global(.peer-caret[data-writing] .peer-caret-name) {
		animation: none;
	}
	@keyframes -global-peer-caret-name {
		0%,
		87% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.room :global(.peer-caret-name) {
			animation-timing-function: steps(1, end);
		}
	}
</style>
