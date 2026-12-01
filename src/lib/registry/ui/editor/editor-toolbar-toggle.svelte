<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { ToolbarGroupItem } from '#lib/registry/ui/toolbar/index.js';
	import type { EditorFormat } from './blocks.js';

	/**
	 * EditorToolbarToggle: one format key of an EditorToolbarGroup, a 36px icon key (the
	 * Toolbar's toggle: pressed into the recess while on). `format`: a mark (`bold`, `italic`,
	 * `strike`, `code`), a list (`bullet-list`, `ordered-list`, `task-list`), `blockquote`,
	 * `code-block`, or `link`, which opens the bar's link field (pressed while the selection is a
	 * link; empty the field to unlink). `aria-label` is required: the key is a glyph.
	 *
	 * @example
	 * <EditorToolbarToggle format="italic" aria-label="Kursiv"><TextItalic aria-hidden="true" /></EditorToolbarToggle>
	 */
	let {
		ref = $bindable(null),
		format,
		...restProps
	}: Omit<ComponentProps<typeof ToolbarGroupItem>, 'value'> & {
		/** What the key switches. */
		format: EditorFormat;
		/** Names the key („Fett“). */
		'aria-label': string;
	} = $props();

</script>

<ToolbarGroupItem
	bind:ref
	value={format}
	data-slot="editor-toolbar-toggle"
	data-format={format}
	{...restProps}
/>
