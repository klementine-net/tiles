<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuContent, DropdownMenuRadioGroup } from '#lib/registry/ui/dropdown-menu/index.js';
	import { getEditorContext } from './context.svelte.js';
	import { currentTextBlock } from './blocks.js';

	/**
	 * EditorToolbarMenuContent: the menu of an EditorToolbarMenu (the DropdownMenu's floating
	 * surface, compact rows), a radio group whose chosen row is the kind of the line the selection
	 * starts in. When it closes after a press, focus goes back to the text; after the keyboard, to
	 * its key.
	 *
	 * @example
	 * <EditorToolbarMenuContent>
	 *   <EditorToolbarMenuItem block="heading-2"><TextHTwo aria-hidden="true" />Überschrift 2</EditorToolbarMenuItem>
	 * </EditorToolbarMenuContent>
	 */
	let {
		ref = $bindable(null),
		children,
		onCloseAutoFocus,
		...restProps
	}: ComponentProps<typeof DropdownMenuContent> = $props();

	const context = getEditorContext('EditorToolbarMenuContent');

	const current = $derived.by(() => {
		void context.tick;
		const editor = context.editor;
		return editor && !editor.isDestroyed ? currentTextBlock(editor) : 'paragraph';
	});

	function handleCloseAutoFocus(event: Event) {
		onCloseAutoFocus?.(event);
		if (event.defaultPrevented || document.documentElement.dataset.modality === 'keyboard') return;
		event.preventDefault();
		context.editor?.commands.focus(undefined, { scrollIntoView: false });
	}
</script>

<DropdownMenuContent
	bind:ref
	size="sm"
	data-slot="editor-toolbar-menu-content"
	data-editor-owner={context.id}
	onCloseAutoFocus={handleCloseAutoFocus}
	{...restProps}
>
	<DropdownMenuRadioGroup bind:value={() => current, () => {}}>
		{@render children?.()}
	</DropdownMenuRadioGroup>
</DropdownMenuContent>
