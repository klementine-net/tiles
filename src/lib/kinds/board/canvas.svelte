<script lang="ts">
	import '@fontsource/caveat/600.css';
	import { untrack, type ComponentProps } from 'svelte';
	import { Canvas, type DrawSveltePlugin, type Editor } from '@klementine/svelte-draw';
	import { toTheme } from '#lib/shell/appearance.js';
	import type { BoardLabels } from './labels.js';

	/**
	 * The engine's canvas as a board shows it: in the app's colours, light or dark with the app,
	 * the whole board in view at the first look. What is given as its child stands in a row above
	 * it. Fills its parent.
	 */
	let {
		editor,
		plugins,
		labels,
		ready,
		around,
		children
	}: {
		editor: Editor;
		plugins: DrawSveltePlugin[];
		labels: BoardLabels;
		/** The shapes are there: the first look can be chosen. */
		ready: boolean;
		around?: ComponentProps<typeof Canvas>['around'];
		children?: ComponentProps<typeof Canvas>['children'];
	} = $props();

	// The first look shows the whole board, once the canvas knows its size; after that the view
	// is the person's own.
	let fitted = false;
	$effect(() => {
		if (!ready || fitted) return;
		const { w, h } = editor.viewport.get();
		if (w === 0 || h === 0) return;
		fitted = true;
		untrack(() => {
			if (editor.getShapeIds().length > 0) editor.zoomToFit();
		});
	});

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
</script>

<div class="canvas">
	<Canvas {editor} {plugins} {scheme} label={labels.canvas} {around} {children} />
</div>

<style>
	.canvas {
		height: 100%;
	}
	/* The engine lays its surface over its whole root and lets what it is given float above.
	   Here the root is two rows: the tools, then the surface, which so begins under them (its
	   size is the canvas's view, so what is fitted to it is never under the tools). */
	.canvas :global(.kd-root) {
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
	.canvas :global(.kd-surface) {
		position: relative;
		inset: auto;
		grid-row: 2;
	}
</style>
