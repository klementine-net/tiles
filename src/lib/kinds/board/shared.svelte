<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Image from 'phosphor-svelte/lib/Image';
	import { download, Editor, toPng } from '@klementine/svelte-draw';
	import { fileName } from '#lib/live/download.js';
	import { m } from '#lib/paraglide/messages.js';
	import { usePictureSrc } from '#lib/pictures/src.js';
	import type { SharedViewProps } from '../shared-views.js';
	import BoardCanvas from './canvas.svelte';
	import { boardLabels, boardPlugins } from './labels.js';
	import { boardSync } from './sync-rules.js';
	import ZoomControl from './zoom-control.svelte';

	/** A board's copy: the canvas, to move around on and to look at closely. */
	let { title, records, offer }: SharedViewProps = $props();

	const plugins = boardPlugins();
	const labels = boardLabels();
	const editor = new Editor({
		plugins,
		// A copy is looked at: nothing is added, and its pictures are the ones it brought.
		assets: { upload: async () => undefined, resolve: usePictureSrc() }
	});
	const { read } = boardSync(editor);
	editor.store.put(
		untrack(() => records).flatMap(({ id, json }) => read(json, id) ?? []),
		'remote'
	);
	editor.setReadOnly(true);

	let room = $state<HTMLElement | null>(null);
	const picture = async () => {
		const png = room && (await toPng(editor, room));
		if (png) download(png, `${fileName(title, 'board')}.png`);
	};
	// An empty board makes no picture.
	onMount(() =>
		offer?.(
			editor.getShapeIds().length > 0
				? [{ id: 'png', label: m.board_download_png(), icon: Image, run: () => void picture() }]
				: []
		)
	);
</script>

<div class="board" bind:this={room}>
	<BoardCanvas {editor} {plugins} {labels} ready>
		<div class="zoom"><ZoomControl {editor} {labels} /></div>
	</BoardCanvas>
</div>

<style>
	.board {
		position: absolute;
		inset: 0;
	}
	.zoom {
		display: flex;
		justify-content: center;
		padding: 4px 12px;
	}
</style>
