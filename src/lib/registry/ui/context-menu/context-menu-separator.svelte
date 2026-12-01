<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuSeparator } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuSeparator: a pause between groups, a 1px line in the cream edge inset to the items'
	 * words.
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: ComponentProps<typeof DropdownMenuSeparator> = $props();
</script>

<DropdownMenuSeparator bind:ref data-slot="context-menu-separator" {...restProps} />
