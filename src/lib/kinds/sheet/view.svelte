<script lang="ts">
	import { Editor, parseRange, rangeName, type Peer, type Pin } from '@klementine/svelte-sheet';
	import { useQuery } from 'convex-svelte';
	import { api } from '#convex/_generated/api.js';
	import type { Note } from '#lib/comments/note.js';
	import { useRoom } from '#lib/comments/room.svelte.js';
	import { useSidePanel } from '#lib/side-panel.svelte.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import { m } from '#lib/paraglide/messages.js';
	import { offerExport } from '#lib/tile-export.svelte.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { cellsOf, commentRange, onCells } from './comments.js';
	import { csvFile, toSheetFile } from './file.js';
	import { sheetSync } from './sync-rules.js';
	import { useLive } from '../../live/use-live.svelte.js';
	import FormulaBar from './formula-bar.svelte';
	import SheetGrid from './grid.svelte';
	import LiveFrame from '../../live/frame.svelte';
	import { hueOf } from '../../live/presence.svelte.js';
	import SheetToolbar from './toolbar.svelte';

	/**
	 * One sheet: a spreadsheet the team and its agents change in place. From the top: the
	 * tools, the entry bar and the grid; what a person types is saved as they go, and what
	 * anyone else changes (a colleague, an agent) shows up without a reload. The frame around it
	 * (live-frame.svelte) holds the bar at the foot and the states; this adds the sheet and its
	 * ways to export (file or CSV, for the tile menu).
	 *
	 * The sheet itself is `@klementine/svelte-sheet`: its editor (the cells, the selection, the
	 * entry being typed) and its grid. This file is where it meets the app: the live sync
	 * listens to the editor's store, the others' places go in as its peers, and the grid gets
	 * the app's colours and words.
	 */
	let { id }: { id: string } = $props();

	// Numbers are read and typed the way the app's language writes them, not the browser's.
	const editor = new Editor({ locale: () => getLocale() });
	// An entry still being typed is kept before the screen goes away.
	const live = useLive(
		() => id,
		{ store: editor.store, ...sheetSync },
		() => editor.commit()
	);

	let grid = $state<{ focus(): void } | null>(null);
	const editing = $derived(editor.editing.get());

	// Where this person is, for the others: the cell, the range, and the cell being typed in.
	$effect(() => {
		const { row, col } = editor.anchor.get();
		const { top, left, bottom, right } = editor.range;
		live.presence.setCells({ row, col, top, left, bottom, right });
		live.presence.setAt(editing ? editor.cellId(editing.row, editing.col) : null);
	});

	// Where the others are, each in their hue; the name says so while they type in their cell.
	$effect(() => {
		editor.peers.set(
			live.presence.people.flatMap((person): Peer[] => {
				const cells = person.cells;
				if (!cells) return [];
				const hue = hueOf(person);
				const writing = person.at === editor.cellId(cells.row, cells.col);
				return [
					{
						...cells,
						id: person.userId,
						color: `var(--person-${hue}-ink)`,
						wash: `var(--person-${hue}-wash)`,
						writing,
						label: writing ? m.presence_writing({ name: person.name }) : person.name
					}
				];
			})
		);
	});

	// Comments: on cells (asked for from the tools, about what is selected: „B2“ or „B2:D8“) or
	// on the whole sheet. A press on what a thread is about selects those cells again. The cells
	// of an open thread carry a pin with its number: the engine's pins (`editor.pins`), which the
	// grid draws and says the press of. A comment stays on its cells when rows or columns are
	// put in or taken out (comments.ts), so every place below is asked for where they stand now.
	const room = useRoom();
	const panel = useSidePanel();
	const notes = useQuery(api.notes.list, () => ({ artifactId: id }));
	/**
	 * The open threads on cells, by what their cells are called now: threads that stand on the
	 * same cells share a pin, whatever they were called when each was written.
	 */
	const pinned = $derived.by(() => {
		const byCells: Record<string, Note[]> = {};
		for (const note of notes.data ?? []) {
			if (note.parentId || note.status === 'resolved') continue;
			const at = cellsOf(editor, note.on?.detail);
			if (at) (byCells[rangeName(at)] ??= []).push(note);
		}
		for (const threads of Object.values(byCells)) threads.sort((a, b) => (a.n ?? 0) - (b.n ?? 0));
		return byCells;
	});
	$effect(() => {
		const pins: Pin[] = [];
		for (const [cells, threads] of Object.entries(pinned)) {
			const [first] = threads;
			pins.push({
				id: cells,
				...parseRange(cells)!,
				label: threads.length > 1 ? `×${threads.length}` : String(first.n ?? ''),
				title:
					threads.length > 1
						? m.comments_here({ count: threads.length })
						: `${m.comment_n({ n: first.n ?? 0 })}: ${first.text.slice(0, 60)}`,
				// Ink while a thread waits for the agent, the comments' wash once it has answered.
				tone: threads.some((thread) => thread.status === 'answered') ? 'answered' : 'open',
				active: threads.some((thread) => thread.id === room.selected)
			});
		}
		// The cells a comment is being written on: a pin without a number, until it is sent.
		const asked = cellsOf(editor, room.picked?.detail);
		if (asked && !pinned[rangeName(asked)]) pins.push({ id: 'draft', ...asked, active: true });
		editor.pins.set(pins);
	});
	/** A pin was pressed: its thread is the selected one in the panel; with several, the next. */
	function openPin(pin: Pin) {
		const threads = pinned[pin.id];
		if (!threads) return;
		const at = threads.findIndex((thread) => thread.id === room.selected);
		room.select(threads[(at + 1) % threads.length].id);
		if (panel?.view !== 'comments') panel?.show('comments');
	}
	$effect(() =>
		room.point({
			// A sheet always has a selected cell: a comment is aimed at the selection from the tools.
			picked: () => null,
			show: (on) => {
				const range = cellsOf(editor, on.detail);
				if (!range) return;
				editor.select({ row: range.top, col: range.left });
				editor.select({ row: range.bottom, col: range.right }, true);
				grid?.focus();
			},
			// Cells are there, written in or not, until their rows or columns are taken out.
			has: (on) => !!cellsOf(editor, on.detail),
			// What they are called now: a row put in above them gave them another name.
			name: (on) => {
				const at = cellsOf(editor, on.detail);
				return at && rangeName(at);
			}
		})
	);
	function comment() {
		editor.commit();
		const range = commentRange({
			range: editor.range,
			whole: editor.whole.get(),
			used: editor.sheet.used(),
			anchor: editor.anchor.get()
		});
		room.ask(onCells(editor, range));
		if (panel?.view !== 'comments') panel?.show('comments');
	}

	const title = () => live.head?.title ?? m.kind_sheet();

	/** The sheet as a file, as it is on this screen right now: everything, formulas and styles too. */
	function downloadSheet() {
		editor.commit();
		const file = toSheetFile(title(), editor.store.snapshot());
		downloadFile(
			`${fileName(title(), 'sheet')}.sheet.json`,
			JSON.stringify(file, null, '\t'),
			'application/json'
		);
	}

	/** The values as CSV, for any other program. */
	function downloadCsv() {
		editor.commit();
		downloadFile(`${fileName(title(), 'sheet')}.csv`, csvFile(editor.sheet), 'text/csv');
	}

	// Its ways to export, for the tile menu (Export) and ⌘K.
	offerExport(() => ({
		ready: live.loaded,
		ways: [
			{ id: 'file', label: m.sheet_download_file(), run: downloadSheet },
			{ id: 'csv', label: m.sheet_download_csv(), run: downloadCsv }
		]
	}));
</script>

<LiveFrame
	{live}
	head
	errorTitle={m.sheet_error_title()}
	contentErrorTitle={m.sheet_cells_error_title()}
>
	<div class="sheet">
		<!-- A press on a tool does not take the focus from the cell being worked on. A menu's
		     button and a field are left alone: they take the focus and hand it back. -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="tools"
			onmousedown={(event) => {
				if (!(event.target as Element).closest('[aria-haspopup], input')) event.preventDefault();
			}}
		>
			<SheetToolbar {editor} onleave={() => grid?.focus()} oncomment={comment} />
		</div>
		<FormulaBar {editor} onleave={() => grid?.focus()} />
		<div class="cells">
			<!-- data, and empty: the grid itself; a sheet with nothing typed is cells to type in -->
			<SheetGrid bind:this={grid} {editor} onpin={openPin} />
		</div>
	</div>
</LiveFrame>

<style>
	.sheet {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
	}
	/* The tile's head: its tools, flat on the view's ground (no floating bar). */
	.tools {
		flex: none;
		padding: 4px 12px 4px calc(12px + var(--screen-lead, 0px));
		overflow-x: auto;
	}
	.cells {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
	}
</style>
