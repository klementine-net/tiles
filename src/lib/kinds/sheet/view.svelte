<script lang="ts">
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import { cellId, Editor, parseRange, type Peer } from '@klementine/svelte-sheet';
	import { useRoom } from '#lib/comments/room.svelte.js';
	import { useSidePanel } from '#lib/side-panel.svelte.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { csvFile, toSheetFile } from './file.js';
	import { sheetSync } from './sync-rules.js';
	import { useLive } from '../../live/use-live.svelte.js';
	import FormulaBar from './formula-bar.svelte';
	import SheetGrid from './grid.svelte';
	import LiveFrame from '../../live/frame.svelte';
	import TileAction from '../../live/tile-action.svelte';
	import { hueOf } from '../../live/presence.svelte.js';
	import SheetToolbar from './toolbar.svelte';

	/**
	 * One sheet: a spreadsheet the team and its agents change in place. Under the bar sit the
	 * tools, the entry bar and the grid; what a person types is saved as they go, and what
	 * anyone else changes (a colleague, an agent) shows up without a reload. The frame around it
	 * (live-frame.svelte) holds the bar and the states; this adds the sheet and Download.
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
		live.presence.setAt(editing ? cellId(editing.row, editing.col) : null);
	});

	// Where the others are, each in their hue; the name says so while they type in their cell.
	$effect(() => {
		editor.peers.set(
			live.presence.people.flatMap((person): Peer[] => {
				const cells = person.cells;
				if (!cells) return [];
				const hue = hueOf(person);
				const writing = person.at === cellId(cells.row, cells.col);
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
	// on the whole sheet. A press on what a thread is about selects those cells again.
	const room = useRoom();
	const panel = useSidePanel();
	$effect(() =>
		room.point({
			// A sheet always has a selected cell: a comment is aimed at the selection from the tools.
			picked: () => null,
			show: (on) => {
				const range = parseRange(on.detail ?? '');
				if (!range) return;
				editor.select({ row: range.top, col: range.left });
				editor.select({ row: range.bottom, col: range.right }, true);
				grid?.focus();
			},
			// The cells of a sheet are always there, written in or not.
			has: () => true
		})
	);
	function comment() {
		editor.commit();
		const { top, left } = editor.range;
		const name = editor.rangeLabel;
		room.ask({ record: cellId(top, left), about: name, detail: name });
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
</script>

<LiveFrame
	{live}
	head
	errorTitle={m.sheet_error_title()}
	contentErrorTitle={m.sheet_cells_error_title()}
>
	{#snippet actions()}
		<TileAction
			id="download"
			label={m.action_download()}
			icon={DownloadSimple}
			ways={[
				{ id: 'file', label: m.sheet_download_file(), run: downloadSheet },
				{ id: 'csv', label: m.sheet_download_csv(), run: downloadCsv }
			]}
			disabled={!live.loaded}
		/>
	{/snippet}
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
			<SheetGrid bind:this={grid} {editor} />
			<!-- empty: a sheet with nothing typed says how it fills -->
			{#if editor.empty && !editing}<p class="hint">{m.sheet_empty()}</p>{/if}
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
	.hint {
		position: absolute;
		top: 30%;
		left: 50%;
		translate: -50% 0;
		width: min(28rem, calc(100% - 48px));
		margin: 0;
		text-align: center;
		color: var(--cream-ink3);
		font-size: var(--text-label);
		pointer-events: none;
	}
</style>
