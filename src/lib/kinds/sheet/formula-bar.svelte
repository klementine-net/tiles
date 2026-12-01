<script lang="ts">
	import { cellName, MAX_CELL_TEXT, type Editor } from '@klementine/svelte-sheet';
	import { m } from '#lib/paraglide/messages.js';
	import { Input } from '#lib/registry/ui/input/index.js';

	/**
	 * The bar above the grid: which cells are selected, and what is typed in the selected cell
	 * (a formula shows here as it was typed, while its cell shows what it works out to). A cell's
	 * kind may have an entry of its own: a small graph's is its range, `=SPARKLINE(B2:B5)`.
	 * Typing here is typing into the cell: Enter keeps the entry and goes down, Tab keeps it and
	 * goes right, Escape drops it; `onleave` hands the keys back to the grid.
	 */
	let { editor, onleave }: { editor: Editor; onleave: () => void } = $props();

	const anchor = $derived(editor.anchor.get());
	const editing = $derived(editor.editing.get());
	const cell = $derived(cellName(anchor));
	const text = $derived(editing ? editing.text : editor.entryOf(anchor.row, anchor.col));

	function onkeydown(event: KeyboardEvent) {
		if (event.isComposing) return;
		if (event.key === 'Enter') {
			editor.commit();
			editor.move(event.shiftKey ? -1 : 1, 0);
		} else if (event.key === 'Tab') {
			editor.commit();
			editor.move(0, event.shiftKey ? -1 : 1);
		} else if (event.key === 'Escape') editor.cancel();
		else return;
		event.preventDefault();
		onleave();
	}
</script>

<div class="bar">
	<span class="name" role="status" aria-label={m.sheet_name_box_label()}>{editor.rangeLabel}</span>
	<Input
		size="sm"
		class="h-8 flex-1 rounded-md font-mono text-label"
		value={text}
		aria-label={m.sheet_edit_label({ cell })}
		maxlength={MAX_CELL_TEXT}
		spellcheck="false"
		autocomplete="off"
		onfocus={() => editor.startEditing('bar')}
		oninput={(event: Event) => {
			if (editor.editing.peek())
				editor.type((event.currentTarget as HTMLInputElement).value, 'bar');
		}}
		onblur={() => editor.commit()}
		{onkeydown}
	/>
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: 10px;
		flex: none;
		padding: 6px 16px;
		border-bottom: 1px solid var(--cream-edge);
	}
	.name {
		flex: none;
		min-width: 64px;
		color: var(--cream-ink2);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
</style>
