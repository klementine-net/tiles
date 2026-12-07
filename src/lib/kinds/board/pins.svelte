<script lang="ts">
	import { onMount } from 'svelte';
	import type { Editor } from '@klementine/svelte-draw';
	import CommentPin from '#lib/comments/comment-pin.svelte';
	import type { Note, On } from '#lib/comments/note.js';
	import { pointOf } from '#lib/comments/place.js';

	/**
	 * The comments on a board, where they belong: a pin at the top right corner of a shape, or
	 * at a place of the page (a comment put on the board itself), in the screen's own pixels, so
	 * it keeps its size at every zoom and follows as the view moves. Pins that would lie on each
	 * other are one. What is out of view, or on another page, has no pin to press. A place a
	 * comment was asked for and is not sent yet has a pin without a number. The layer lies over
	 * the canvas's surface and takes no press but on a pin; while a place for a comment is being
	 * chosen (`placing`) it takes the one press that says where, and the canvas none.
	 */
	let {
		editor,
		threads,
		draft = null,
		surface,
		placing = false,
		onplace
	}: {
		editor: Editor;
		/** The threads' first comments that are on a shape or a place, resolved ones included. */
		threads: Note[];
		/** The place the comment being written is on. */
		draft?: On | null;
		/** The canvas's surface: the pins are placed in its room. */
		surface: HTMLElement | null;
		/** The next press on the canvas says where a comment goes. */
		placing?: boolean;
		/** That press, in the surface's own pixels. */
		onplace?: (screen: { x: number; y: number }) => void;
	} = $props();

	const SIZE = 24;
	type Pin = { key: string; ids: string[]; x: number; y: number };
	let pins = $state.raw<Pin[]>([]);
	let drafted = $state.raw<{ x: number; y: number } | null>(null);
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
			const page = editor.pageId.peek();
			/** Where a thing is on the screen; nothing where it is gone, elsewhere or out of view. */
			const spot = (on: On) => {
				const place = pointOf(on.detail);
				let at;
				if (place) {
					if (on.record !== page) return;
					at = editor.pageToScreen(place);
				} else {
					const shape = editor.getShape(on.record);
					if (!shape) return;
					const box = editor.getShapePageBounds(shape);
					at = editor.pageToScreen({ x: box.x + box.w, y: box.y });
				}
				// Out of view: nothing to press, and nothing to come to with Tab.
				if (at.x < 0 || at.y < 0 || at.x > width || at.y > height) return;
				return at;
			};
			for (const note of threads) {
				if (!note.on || note.status === 'resolved') continue;
				const at = spot(note.on);
				if (!at) continue;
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
			const mark = draft ? spot(draft) : undefined;
			const here = mark ? { x: Math.round(mark.x), y: Math.round(mark.y) } : null;
			const now = JSON.stringify([next, place, here]);
			if (now === before) return;
			before = now;
			pins = next;
			room = place;
			drafted = here;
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
	{#if drafted}
		<div class="at" style:translate="{drafted.x}px {drafted.y}px"><CommentPin draft /></div>
	{/if}
	{#if placing}
		<div
			class="placing"
			role="presentation"
			onpointerdown={(event) => {
				if (event.button !== 0) return;
				event.preventDefault();
				const box = event.currentTarget.getBoundingClientRect();
				onplace?.({ x: event.clientX - box.left, y: event.clientY - box.top });
			}}
		></div>
	{/if}
</div>

<style>
	.pins {
		position: absolute;
		z-index: 2;
		overflow: hidden;
		pointer-events: none;
	}
	/* Over the canvas and the pins while a place is chosen. */
	.placing {
		position: absolute;
		inset: 0;
		cursor: crosshair;
		pointer-events: auto;
		touch-action: none;
	}
	/* The pin's corner points at the shape's corner, or at the place. */
	.at {
		position: absolute;
		left: -4px;
		top: -20px;
		pointer-events: auto;
	}
</style>
