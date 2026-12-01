<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenu } from '#lib/registry/ui/dropdown-menu/index.js';
	import { getEditorToolbar } from './toolbar-context.js';

	/**
	 * EditorToolbarMenu: a key of the bar that opens a menu, for the kind of the line (text,
	 * headings, code). The DropdownMenu: compose EditorToolbarMenuTrigger and
	 * EditorToolbarMenuContent with EditorToolbarMenuItems inside. While it is open the bar stays.
	 *
	 * @example
	 * <EditorToolbarMenu>
	 *   <EditorToolbarMenuTrigger aria-label="Blockart"><TextH aria-hidden="true" /></EditorToolbarMenuTrigger>
	 *   <EditorToolbarMenuContent>
	 *     <EditorToolbarMenuItem block="paragraph"><TextT aria-hidden="true" />Text</EditorToolbarMenuItem>
	 *     <EditorToolbarMenuItem block="heading-1"><TextHOne aria-hidden="true" />Überschrift 1</EditorToolbarMenuItem>
	 *   </EditorToolbarMenuContent>
	 * </EditorToolbarMenu>
	 */
	let { open = $bindable(false), onOpenChange, ...restProps }: ComponentProps<typeof DropdownMenu> = $props();

	const toolbar = getEditorToolbar('EditorToolbarMenu');
</script>

<DropdownMenu
	bind:open
	onOpenChange={(next) => {
		toolbar.setMenuOpen(next);
		onOpenChange?.(next);
	}}
	{...restProps}
/>
