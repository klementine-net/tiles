<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuRadioItem } from '#lib/registry/ui/dropdown-menu/index.js';
	import { getEditorToolbar } from './toolbar-context.js';
	import { setBlock, type EditorTextBlock } from './blocks.js';

	/**
	 * EditorToolbarMenuItem: one kind in an EditorToolbarMenuContent (a radio row: the dot marks
	 * the line's kind). Choosing it turns the lines of the selection into `block`: text, a heading
	 * (1–3) or code. A leading glyph and the caller's words.
	 *
	 * @example
	 * <EditorToolbarMenuItem block="paragraph"><TextT aria-hidden="true" />Text</EditorToolbarMenuItem>
	 */
	let {
		ref = $bindable(null),
		block,
		onSelect,
		...restProps
	}: Omit<ComponentProps<typeof DropdownMenuRadioItem>, 'value'> & {
		/** The kind this row makes. */
		block: EditorTextBlock;
	} = $props();

	const toolbar = getEditorToolbar('EditorToolbarMenuItem');
</script>

<DropdownMenuRadioItem
	bind:ref
	value={block}
	data-slot="editor-toolbar-menu-item"
	onSelect={(event) => {
		onSelect?.(event);
		if (event.defaultPrevented) return;
		toolbar.run(document.documentElement.dataset.modality === 'keyboard', (chain) => setBlock(chain, block));
	}}
	{...restProps}
/>
