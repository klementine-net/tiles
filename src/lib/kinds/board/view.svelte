<script lang="ts">
	import { untrack } from 'svelte';
	import { useQuery } from 'convex-svelte';
	import { Editor } from '@klementine/svelte-draw';
	import { api } from '#convex/_generated/api.js';
	import { pointDetail, pointOf } from '#lib/comments/place.js';
	import { usePlacing } from '#lib/comments/placing.svelte.js';
	import { useRoom } from '#lib/comments/room.svelte.js';
	import {
		ContextMenu,
		ContextMenuContent,
		ContextMenuTrigger
	} from '#lib/registry/ui/context-menu/index.js';
	import { toBoardFile } from './format.js';
	import { boardSync } from './sync-rules.js';
	import { downloadFile, fileName } from '#lib/live/download.js';
	import { m } from '#lib/paraglide/messages.js';
	import { offerExport } from '#lib/tile-export.svelte.js';
	import { bringPictures } from '#lib/pictures/files.js';
	import { usePictureSrc } from '#lib/pictures/src.js';
	import { usePictures } from '#lib/pictures/use-pictures.js';
	import BoardCanvas from './canvas.svelte';
	import CanvasMenu from './canvas-menu.svelte';
	import { boardLabels, boardPlugins } from './labels.js';
	import { glidingPeers } from './peers.ts';
	import BoardPins from './pins.svelte';
	import { boardText } from './text.ts';
	import { POINTER_SELECTION } from '../../live/presence.ts';
	import { hueOf } from '../../live/presence.svelte.js';
	import { useLive } from '../../live/use-live.svelte.js';
	import LiveFrame from '../../live/frame.svelte';
	import BoardTools from './tool-bar.svelte';

	/**
	 * One board: a whiteboard the team and its agents change in place. Its tools stand flat in
	 * a row at the top (tool-bar.svelte) and the canvas fills the screen under them; what a
	 * person draws is saved as they go, and what anyone else changes (a colleague, an agent)
	 * shows up without a reload. The frame around it (live-frame.svelte) holds the bar at the
	 * foot and the states; this adds the tools, the canvas, its right-click menu, the pins of
	 * the comments on its shapes and on places of the board, and its file for the tile menu's
	 * Export.
	 * The engine (svelte-draw) brings the canvas alone; every control here is the board's own.
	 */
	let { id }: { id: string } = $props();

	// The plugins are fixed for an editor's life; their names are read once, in the viewer's language.
	const plugins = boardPlugins();
	const pictures = usePictures(() => live.head?.workspaceId);
	const src = usePictureSrc();
	/** How many pictures are on their way. */
	let picturing = $state(0);
	const editor = new Editor({
		plugins,
		assets: {
			// A file that was not kept is said; the engine then adds nothing.
			async upload(file) {
				picturing++;
				try {
					return await pictures.add(file);
				} catch (error) {
					pictures.failed(error);
				} finally {
					picturing--;
				}
			},
			resolve: src
		}
	});
	const labels = $derived(boardLabels());

	const live = useLive(() => id, { store: editor.store, ...boardSync(editor) });

	const empty = $derived(live.loaded && editor.getShapeIds().length === 0);

	// Shapes copied from another board or another app of the engine's bring their pictures' files
	// along: each is kept here, and only then sent (boardSync).
	$effect(() =>
		editor.store.listen((diff, from) => {
			if (from !== 'user') return;
			for (const asset of Object.values(diff.added)) {
				if (asset.type !== 'asset' || !asset.src.startsWith('data:')) continue;
				void fetch(asset.src)
					.then((file) => file.blob())
					.then((file) => editor.assets.upload(file))
					.then((kept) => {
						if (kept && editor.store.has(asset.id)) editor.store.put([{ ...asset, src: kept }]);
					});
			}
		})
	);

	/** The canvas's surface: the menu's copy of the selection as a picture is made from it. */
	let surface = $state<HTMLElement | null>(null);

	// Comments: on a shape (the picked one is what a new comment would be on), on a place of the
	// board (a point on one of its pages, kept as the page and the point: comments/place.ts), or
	// on the whole board. Open threads show as a pin at the shape's corner or at the place
	// (pins.svelte).
	const room = useRoom();
	const notes = useQuery(api.notes.list, () => ({ artifactId: id }));
	const onBoard = $derived((notes.data ?? []).filter((note) => !note.parentId && note.on));
	/** What a shape is called in a comment: its words, else that it is a shape. */
	function aboutShape(shape: unknown): string {
		const words = boardText(shape).trim().replace(/\s+/g, ' ');
		if (!words) return m.comment_shape();
		return words.length > 60 ? `${words.slice(0, 59)}…` : words;
	}
	const hasPage = (pageId: string) => editor.getPages().some((page) => page.id === pageId);
	$effect(() =>
		room.point({
			picked: () => {
				const [first] = editor.selection.get();
				const shape = first ? editor.getShape(first) : undefined;
				return shape ? { record: shape.id, about: aboutShape(shape) } : null;
			},
			show: (on) => {
				const place = pointOf(on.detail);
				if (place) {
					// A place: its page comes to the front and the place to the middle of the view.
					if (!hasPage(on.record)) return;
					if (editor.pageId.get() !== on.record) editor.setPage(on.record);
					const seen = editor.getViewportPageBounds();
					const z = editor.camera.get().z;
					editor.pan((seen.x + seen.w / 2 - place.x) * z, (seen.y + seen.h / 2 - place.y) * z);
					return;
				}
				if (!editor.getShape(on.record)) return;
				editor.select([on.record]);
				editor.zoomToSelection();
			},
			has: (on) =>
				!live.loaded ||
				(pointOf(on.detail) ? hasPage(on.record) : editor.getShape(on.record) !== undefined),
			name: (on) => {
				if (pointOf(on.detail)) return m.comment_place_board();
				const shape = editor.getShape(on.record);
				return shape && aboutShape(shape);
			}
		})
	);
	// The tools' comment key asks for a comment (on the picked shape, else the whole board) and
	// lets the next press on the canvas say where it goes instead: a shape, or a place.
	const placing = usePlacing(() => notes.data?.length ?? -1);
	/** A press on the canvas while a place is chosen, in the canvas's own pixels. */
	function place(screen: { x: number; y: number }) {
		const at = editor.screenToPage(screen);
		const hit = editor.getShapeAtPoint(at);
		if (hit) {
			const shape = editor.getSelectable(hit);
			editor.select([shape.id]);
			placing.put({ record: shape.id, about: aboutShape(shape) });
		} else {
			placing.put({
				record: editor.pageId.get(),
				about: m.comment_place_board(),
				detail: pointDetail(at)
			});
		}
	}
	// The place a comment was asked for and is not sent yet: a pin without a number stands there.
	const drafted = $derived.by(() => {
		const on = room.picked;
		return on && pointOf(on.detail) ? on : null;
	});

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
	async function download() {
		const title = live.head?.title ?? m.kind_board();
		const records = editor.store.snapshot();
		const file = toBoardFile(title, records, await bringPictures(JSON.stringify(records), src));
		downloadFile(
			`${fileName(title, 'board')}.board.json`,
			JSON.stringify(file, null, '\t'),
			'application/json'
		);
	}

	// Its ways to export, for the tile menu (Export) and ⌘K.
	offerExport(() => ({
		ready: live.loaded,
		ways: [{ id: 'file', label: m.action_download(), run: () => void download() }]
	}));
</script>

<LiveFrame
	{live}
	head
	errorTitle={m.board_error_title()}
	contentErrorTitle={m.board_shapes_error_title()}
>
	<!-- The canvas, with the board's own row of tools as its child and its right-click menu
	     around its surface (nothing floats over the canvas). What the engine adds later
	     (pages) comes in only once the board can keep it. -->
	<div
		class="board"
		role="presentation"
		onpointerenter={() => (over = true)}
		onpointerleave={() => {
			over = false;
			live.presence.setPointer(null);
		}}
	>
		<BoardCanvas {editor} {plugins} {labels} ready={live.loaded}>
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
			<BoardTools {editor} {plugins} {labels} oncomment={placing.key} placing={placing.on} />
		</BoardCanvas>
		<BoardPins
			{editor}
			threads={onBoard}
			draft={drafted}
			{surface}
			placing={placing.on}
			onplace={place}
		/>
		<!-- empty: a board with nothing on it says how it fills -->
		{#if placing.on}<p class="hint" role="status">{m.comment_place_hint()}</p>
		{:else if picturing > 0}<p class="hint" role="status">{m.picture_adding()}</p>
		{:else if empty}<p class="hint">{m.board_empty()}</p>{/if}
	</div>
</LiveFrame>

<style>
	.board {
		position: relative;
		height: 100%;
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
