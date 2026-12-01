<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuLabel } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuLabel: words at the top of a menu that are not an action and name no group (body
	 * type, semibold, ink).
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: ComponentProps<typeof DropdownMenuLabel> = $props();
</script>

<DropdownMenuLabel bind:ref data-slot="context-menu-label" {...restProps} />
