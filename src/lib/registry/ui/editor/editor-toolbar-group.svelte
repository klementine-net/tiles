<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { ToolbarGroup } from '#lib/registry/ui/toolbar/index.js';
	import { getEditorContext } from './context.svelte.js';
	import { getEditorToolbar } from './toolbar-context.js';
	import { formatActive, toggleFormat, type EditorFormat } from './blocks.js';

	const FORMATS: EditorFormat[] = [
		'bold',
		'italic',
		'strike',
		'code',
		'link',
		'bullet-list',
		'ordered-list',
		'task-list',
		'blockquote',
		'code-block'
	];

	/**
	 * EditorToolbarGroup: toggles of the bar that belong together (the Toolbar's group of icon
	 * keys, several on at once): each EditorToolbarToggle is pressed while its format is on for the
	 * selection. Name it with `aria-label` where the glyphs alone do not tell („Schrift“, „Listen“).
	 *
	 * @example
	 * <EditorToolbarGroup aria-label="Listen">
	 *   <EditorToolbarToggle format="bullet-list" aria-label="Aufzählung"><ListBullets aria-hidden="true" /></EditorToolbarToggle>
	 * </EditorToolbarGroup>
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: Omit<ComponentProps<typeof ToolbarGroup>, 'type' | 'value' | 'onValueChange' | 'size' | 'variant'> = $props();

	const context = getEditorContext('EditorToolbarGroup');
	const toolbar = getEditorToolbar('EditorToolbarGroup');

	// Pressed = on for the selection; the keys change the text, the text changes this.
	const active = $derived.by(() => {
		void context.tick;
		const editor = context.editor;
		if (!editor || editor.isDestroyed) return [];
		return FORMATS.filter((format) => formatActive(editor, format));
	});

	// A key was pressed (pointer, Enter or Space): the group's value says which. From the keyboard
	// focus stays on the key; the link opens the bar's field.
	function press(next: string[]) {
		const format = (next.find((f) => !active.includes(f as EditorFormat)) ??
			active.find((f) => !next.includes(f))) as EditorFormat | undefined;
		if (!format) return;
		if (format === 'link') return toolbar.editLink();
		toolbar.run(document.documentElement.dataset.modality === 'keyboard', (chain) => toggleFormat(chain, format));
	}
</script>

<ToolbarGroup
	bind:ref
	type="multiple"
	size="icon"
	bind:value={() => active, press}
	data-slot="editor-toolbar-group"
	{...restProps}
/>
