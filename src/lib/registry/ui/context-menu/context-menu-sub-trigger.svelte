<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuSubTrigger } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuSubTrigger: an item that opens a sub-menu (resting the pointer on it, →, Enter or
	 * Space), a caret in ink 3 at its end; it stays recessed while its sub-menu is open.
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: ComponentProps<typeof DropdownMenuSubTrigger> = $props();
</script>

<DropdownMenuSubTrigger bind:ref data-slot="context-menu-sub-trigger" {...restProps} />
