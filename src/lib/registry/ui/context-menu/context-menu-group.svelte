<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuGroup } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuGroup: items that belong together; name it with a ContextMenuGroupHeading.
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: ComponentProps<typeof DropdownMenuGroup> = $props();
</script>

<DropdownMenuGroup bind:ref data-slot="context-menu-group" {...restProps} />
