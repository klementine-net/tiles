<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { CommandItem } from '#lib/registry/ui/command/index.js';
	import { getBlockMenu } from './editor-block-menu.svelte';
	import type { EditorBlock } from './blocks.js';

	/**
	 * EditorBlockMenuItem: one block in the `/` menu, the Command's row (a leading Phosphor icon in
	 * ink 2, the words, a quiet hint at the end such as the markdown that makes it). Choosing it
	 * turns the line into `block` and removes the typed `/…`. It matches on its words and on
	 * `keywords` (other names: „h1“, „Liste“, „todo“).
	 *
	 * @example
	 * <EditorBlockMenuItem block="task-list" keywords={['todo', 'Aufgabe']}>
	 *   <CheckCircle aria-hidden="true" />To-do-Liste<EditorBlockMenuShortcut>[]</EditorBlockMenuShortcut>
	 * </EditorBlockMenuItem>
	 */
	let {
		ref = $bindable(null),
		block,
		onSelect,
		...restProps
	}: Omit<ComponentProps<typeof CommandItem>, 'value'> & {
		/** The block this row makes. */
		block: EditorBlock;
	} = $props();

	const menu = getBlockMenu('EditorBlockMenuItem');
</script>

<CommandItem
	bind:ref
	data-slot="editor-block-menu-item"
	data-block={block}
	onSelect={() => {
		onSelect?.();
		menu.insert(block);
	}}
	{...restProps}
/>
