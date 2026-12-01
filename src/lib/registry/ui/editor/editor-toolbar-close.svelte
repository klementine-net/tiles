<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import X from 'phosphor-svelte/lib/X';
	import { ToolbarButton } from '#lib/registry/ui/toolbar/index.js';
	import { getEditorToolbar } from './toolbar-context.js';

	/**
	 * EditorToolbarClose: the × at the end of the bar. Hides the bar until the selection changes;
	 * the selection stays and focus goes back to the text. Draws an X unless given another glyph.
	 * `aria-label` is required („Schließen“).
	 *
	 * @example
	 * <EditorToolbarClose aria-label="Schließen" />
	 */
	let {
		ref = $bindable(null),
		children,
		onclick,
		...restProps
	}: Omit<ComponentProps<typeof ToolbarButton>, 'size'> & {
		/** Names the key („Schließen“). */
		'aria-label': string;
	} = $props();

	const toolbar = getEditorToolbar('EditorToolbarClose');
</script>

<ToolbarButton
	bind:ref
	size="icon"
	data-slot="editor-toolbar-close"
	onclick={(event) => {
		onclick?.(event);
		if (!event.defaultPrevented) toolbar.dismiss();
	}}
	{...restProps}
>
	{#if children}{@render children()}{:else}<X aria-hidden="true" />{/if}
</ToolbarButton>
