<script lang="ts">
	import '@fontsource/caveat/600.css';
	import { untrack } from 'svelte';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import { Canvas, Editor } from '@klementine/svelte-draw';
	import {
		ContextMenu,
		ContextMenuContent,
		ContextMenuTrigger
	} from '#lib/registry/ui/context-menu/index.js';
	import { toBoardFile } from './format.js';
	import { boardSync } from './sync-rules.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import { m } from '#lib/paraglide/messages.js';
	import { toTheme } from '#lib/shell/appearance.js';
	import CanvasMenu from './canvas-menu.svelte';
	import { boardLabels, boardPlugins } from './labels.js';
	import { glidingPeers } from './peers.ts';
	import { POINTER_SELECTION } from '../../live/presence.ts';
	import { hueOf } from '../../live/presence.svelte.js';
	import { useLive } from '../../live/use-live.svelte.js';
	import LiveFrame from '../../live/frame.svelte';
	import TileAction from '../../live/tile-action.svelte';
	import BoardTools from './tool-bar.svelte';

	/**
	 * One board: a whiteboard the team and its agents change in place. Its tools stand flat in
	 * a row at the top (tool-bar.svelte) and the canvas fills the screen under them; what a
	 * person draws is saved as they go, and what anyone else changes (a colleague, an agent)
	 * shows up without a reload. The frame around it (live-frame.svelte) holds the bar at the
	 * foot and the states; this adds the tools, the canvas, its right-click menu and Download.
	 * The engine (svelte-draw) brings the canvas alone; every control here is the board's own.
	 */
	let { id }: { id: string } = $props();

	// The plugins are fixed for an editor's life; their names are read once, in the viewer's language.
	const plugins = boardPlugins();
	const editor = new Editor({ plugins });
	const labels = $derived(boardLabels());

	const live = useLive(() => id, { store: editor.store, ...boardSync(editor) });

	// The first look shows the whole board, once the canvas knows its size; after that the view
	// is the person's own.
	let fitted = false;
	$effect(() => {
		if (!live.loaded || fitted) return;
		const { w, h } = editor.viewport.get();
		if (w === 0 || h === 0) return;
		fitted = true;
		untrack(() => {
			if (editor.getShapeIds().length > 0) editor.zoomToFit();
		});
	});

	const empty = $derived(live.loaded && editor.getShapeIds().length === 0);

	// The canvas is light or dark with the app: the appearance the person chose, and the
	// system's while they chose none (the theme's tokens follow the same two).
	let scheme = $state<'light' | 'dark' | 'auto'>('auto');
	$effect(() => {
		const read = () => {
			const theme = toTheme(document.documentElement.dataset.theme);
			scheme = theme === 'system' ? 'auto' : theme;
		};
		read();
		const watcher = new MutationObserver(read);
		watcher.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme']
		});
		return () => watcher.disconnect();
	});

	/** The canvas's surface: the menu's copy of the selection as a picture is made from it. */
	let surface = $state<HTMLElement | null>(null);

	// The others' pointers and what they have picked, drawn by the engine in each one's hue.
	const peers = glidingPeers(editor);
	$effect(() => {
		const next = live.presence.people.flatMap((person) =>
			person.pointer
				? [
						{
							id: person.userId,
							name: person.name,
							color: `var(--person-${hueOf(person)}-ink)`,
							pageId: person.pointer.page,
							cursor: { x: person.pointer.x, y: person.pointer.y },
							selection: person.pointer.selection
						}
					]
				: []
		);
		// The engine's own state moves with it; this effect does not follow that.
		untrack(() => peers.set(next));
	});
	$effect(() => () => peers.stop());

	// This person's pointer and picks, for the others, while the pointer is over the board.
	let over = false;
	function sendPointer() {
		if (!over) return;
		const { x, y } = editor.pointerPage.peek();
		live.presence.setPointer({
			page: editor.pageId.peek(),
			x,
			y,
			selection: [...editor.selection.peek()].slice(0, POINTER_SELECTION)
		});
	}
	$effect(() => {
		const stops = [
			editor.pointerPage.listen(sendPointer),
			editor.selection.listen(sendPointer),
			editor.pageId.listen(sendPointer)
		];
		return () => {
			for (const stop of stops) stop();
		};
	});

	/** The board as a file, as it is on this screen right now. */
	function download() {
		const title = live.head?.title ?? m.kind_board();
		const file = toBoardFile(title, editor.store.snapshot());
		downloadFile(
			`${fileName(title, 'board')}.board.json`,
			JSON.stringify(file, null, '\t'),
			'application/json'
		);
	}
</script>

<LiveFrame
	{live}
	head
	errorTitle={m.board_error_title()}
	contentErrorTitle={m.board_shapes_error_title()}
>
	{#snippet actions()}
		<TileAction
			id="download"
			label={m.action_download()}
			icon={DownloadSimple}
			onselect={download}
			disabled={!live.loaded}
		/>
	{/snippet}
	<!-- The canvas, with the board's own row of tools as its child and its right-click menu
	     around its surface (nothing floats over the canvas). What the engine adds later (pages,
	     pictures) comes in only once the board can keep it. -->
	<div
		class="board"
		role="presentation"
		onpointerenter={() => (over = true)}
		onpointerleave={() => {
			over = false;
			live.presence.setPointer(null);
		}}
	>
		<Canvas {editor} {plugins} {scheme} label={labels.canvas}>
			{#snippet around(canvas)}
				<ContextMenu>
					<ContextMenuTrigger bind:ref={surface}>
						{#snippet child({ props })}{@render canvas(props)}{/snippet}
					</ContextMenuTrigger>
					<ContextMenuContent>
						<CanvasMenu {editor} {labels} canvas={surface} />
					</ContextMenuContent>
				</ContextMenu>
			{/snippet}
			<BoardTools {editor} {plugins} {labels} />
		</Canvas>
		<!-- empty: a board with nothing on it says how it fills -->
		{#if empty}<p class="hint">{m.board_empty()}</p>{/if}
	</div>
</LiveFrame>

<style>
	.board {
		position: relative;
		height: 100%;
	}
	/* The engine lays its surface over its whole root and lets what it is given float above.
	   Here the root is two rows: the tools, then the surface, which so begins under them (its
	   size is the canvas's view, so what is fitted to it is never under the tools). */
	.board :global(.kd-root) {
		/* What the canvas takes from the page around it is the theme's, so it is one with the
		   app; its shape colours stay its own. */
		--kd-ground: var(--canvas-ground);
		--kd-ink: var(--cream-ink);
		--kd-line: var(--line-strong);
		--kd-layer: var(--layer);
		--kd-select: var(--color-focus);
		--kd-font-sans: var(--font-sans);
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto minmax(0, 1fr);
	}
	.board :global(.kd-surface) {
		position: relative;
		inset: auto;
		grid-row: 2;
	}
	.hint {
		position: absolute;
		top: 76px;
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
