<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import { DropdownMenuTrigger } from '#lib/registry/ui/dropdown-menu/index.js';
	import { ToolbarButton } from '#lib/registry/ui/toolbar/index.js';
	import { cn } from '#lib/utils.js';

	/**
	 * EditorToolbarMenuTrigger: the key that opens an EditorToolbarMenu, a glyph and a small caret
	 * (the caret says „a menu, not an action“), in the bar's 36px pill. Part of the bar's arrow
	 * keys; Enter, Space or ↓ open the menu. `aria-label` is required: the key is a glyph.
	 *
	 * @example
	 * <EditorToolbarMenuTrigger aria-label="Blockart"><TextH aria-hidden="true" /></EditorToolbarMenuTrigger>
	 */
	let {
		class: className,
		children,
		...restProps
	}: Omit<ComponentProps<typeof ToolbarButton>, 'children' | 'size'> & {
		/** Names the key („Blockart“). */
		'aria-label': string;
		children?: Snippet;
	} = $props();
</script>

<DropdownMenuTrigger>
	{#snippet child({ props })}
		<ToolbarButton
			{...props}
			data-slot="editor-toolbar-menu-trigger"
			class={cn('gap-1 px-2.5 text-cream-ink-2 data-[state=open]:bg-cream-strong data-[state=open]:text-cream-ink', className)}
			{...restProps}
		>
			{@render children?.()}
			<CaretDown class="size-3" weight="bold" aria-hidden="true" />
		</ToolbarButton>
	{/snippet}
</DropdownMenuTrigger>
