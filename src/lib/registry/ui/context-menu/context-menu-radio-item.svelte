<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuRadioItem } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuRadioItem: one choice in a ContextMenuRadioGroup; the chosen one carries a drawn
	 * ink dot in the icon column.
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: ComponentProps<typeof DropdownMenuRadioItem> = $props();
</script>

<DropdownMenuRadioItem bind:ref data-slot="context-menu-radio-item" {...restProps} />
