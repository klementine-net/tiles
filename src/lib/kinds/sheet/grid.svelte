<script lang="ts">
	import { Grid, type Editor, type GridLabels, type Pin } from '@klementine/svelte-sheet';
	import '@klementine/svelte-sheet/sheet.css';
	import { errorText } from '#lib/i18n.js';
	import { m } from '#lib/paraglide/messages.js';
	import { toast } from '#lib/registry/ui/toast/index.js';
	import { appCode } from './errors.js';

	/** The engine's grid as a sheet shows it: in the app's words and colours. Fills its parent. */
	let {
		editor,
		autofocus = true,
		onpin
	}: {
		editor: Editor;
		autofocus?: boolean;
		/** A pin on cells was pressed (`editor.pins`: a comment's). */
		onpin?: (pin: Pin) => void;
	} = $props();

	/** What the grid says, in the app's language. */
	const labels: GridLabels = {
		grid: m.sheet_grid_label(),
		cell: (cell, value) => m.sheet_cell_value({ cell, value }),
		emptyCell: (cell) => m.sheet_cell_empty({ cell }),
		invalidCell: (cell, value) => m.sheet_cell_not_taken({ cell, value }),
		noOptions: m.sheet_no_options(),
		resizeColumn: (column) => m.sheet_resize_column({ column })
	};

	let grid = $state<{ focus(): void } | null>(null);
	/** Gives the grid the keys. */
	export const focus = () => grid?.focus();
</script>

<!-- A key that did nothing says why (no room for the rows it was to put in): otherwise a
     person presses it again and again. -->
<div class="grid-room">
	<Grid
		bind:this={grid}
		{editor}
		{labels}
		{autofocus}
		{onpin}
		onrefused={(code) => toast({ title: errorText(appCode(code)), variant: 'butter' })}
	/>
</div>

<style>
	.grid-room {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	/* The grid is the engine's, in the app's colours: every colour it draws with is one of its
	   own properties, set here from the theme's tokens, so it follows the app's light and dark
	   and never the grid's own `scheme`. The one place that styles the engine's classes. */
	.grid-room :global(.ks-root) {
		--ks-ground: var(--surface);
		--ks-head: var(--canvas-ground);
		--ks-head-on: var(--cream-edge);
		--ks-ink: var(--cream-ink);
		--ks-ink-quiet: var(--cream-ink3);
		--ks-line: var(--line);
		--ks-line-strong: var(--line-strong);
		--ks-select: var(--color-focus);
		--ks-float: var(--shadow-float);
		/* A small graph that rises, and one that falls: the theme's success and its signal red. */
		--ks-up: var(--green-ink);
		--ks-down: var(--danger-ink);
		/* A comment's pin on its cells, as a pin is everywhere (comment-pin.svelte): ink while the
		   thread waits for the agent. */
		--ks-pin: var(--cream-ink);
	}
	/* Once the agent has answered: the comments' own wash, with its ink on the flag. */
	.grid-room :global(.ks-pin[data-tone='answered']) {
		--ks-pin: var(--butter-sunk);
	}
	.grid-room :global(.ks-pin[data-tone='answered'] > .ks-pin-flag) {
		color: var(--butter-ink);
	}
	/* Someone's name on their cell is a caption of the app. */
	.grid-room :global(.ks-peer-name) {
		font-size: var(--text-caption);
	}
</style>
