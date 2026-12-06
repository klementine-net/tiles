<script lang="ts">
	import { onMount } from 'svelte';
	import type { Editor } from '@klementine/svelte-draw';
	import CommentPin from '#lib/comments/comment-pin.svelte';
	import type { Note } from '#lib/comments/note.js';

	/**
	 * The comments on a board's shapes, where the shapes are: a pin at each one's top right
	 * corner, in the screen's own pixels, so it keeps its size at every zoom and follows the
	 * shape as the view moves. Pins that would lie on each other are one. A shape that is out of
	 * view has no pin to press. The layer lies over the canvas's surface and takes no press but
	 * on a pin.
	 */
	let {
		editor,
		threads,
		surface
	}: {
		editor: Editor;
		/** The threads' first comments that are on a shape, resolved ones included. */
		threads: Note[];
		/** The canvas's surface: the pins are placed in its room. */
		surface: HTMLElement | null;
	} = $props();

	const SIZE = 24;
	type Pin = { key: string; ids: string[]; x: number; y: number };
	let pins = $state.raw<Pin[]>([]);
	let room = $state({ left: 0, top: 0, width: 0, height: 0 });

	onMount(() => {
		let frame = 0;
		let before = '';
		const look = () => {
			frame = requestAnimationFrame(look);
			const layer = surface?.offsetParent as HTMLElement | null;
			if (!surface || !layer) return;
			const next: Pin[] = [];
			const width = surface.clientWidth;
			const height = surface.clientHeight;
			for (const note of threads) {
				if (!note.on || note.status === 'resolved') continue;
				const shape = editor.getShape(note.on.record);
				if (!shape) continue;
				const box = editor.getShapePageBounds(shape);
				const at = editor.pageToScreen({ x: box.x + box.w, y: box.y });
				// Out of view: nothing to press, and nothing to come to with Tab.
				if (at.x < 0 || at.y < 0 || at.x > width || at.y > height) continue;
				const near = next.find((pin) => Math.hypot(pin.x - at.x, pin.y - at.y) < SIZE);
				if (near) near.ids.push(note.id);
				else next.push({ key: note.id, ids: [note.id], x: Math.round(at.x), y: Math.round(at.y) });
			}
			const place = {
				left: surface.offsetLeft,
				top: surface.offsetTop,
				width,
				height
			};
			const now = JSON.stringify([next, place]);
			if (now === before) return;
			before = now;
			pins = next;
			room = place;
		};
		look();
		return () => cancelAnimationFrame(frame);
	});
</script>

<div
	class="pins"
	style:left="{room.left}px"
	style:top="{room.top}px"
	style:width="{room.width}px"
	style:height="{room.height}px"
>
	{#each pins as pin (pin.key)}
		<div class="at" style:translate="{pin.x}px {pin.y}px">
			<CommentPin threads={threads.filter((note) => pin.ids.includes(note.id))} />
		</div>
	{/each}
</div>

<style>
	.pins {
		position: absolute;
		z-index: 2;
		overflow: hidden;
		pointer-events: none;
	}
	/* The pin's corner points at the shape's corner. */
	.at {
		position: absolute;
		left: -4px;
		top: -20px;
		pointer-events: auto;
	}
</style>
