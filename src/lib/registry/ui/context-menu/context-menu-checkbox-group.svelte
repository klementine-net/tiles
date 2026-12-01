<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuCheckboxGroup } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuCheckboxGroup: several ContextMenuCheckboxItems sharing one `bind:value` (the
	 * values of the checked ones). Name it with a ContextMenuGroupHeading inside.
	 */
	let {
		ref = $bindable(null),
		value = $bindable([]),
		...restProps
	}: ComponentProps<typeof DropdownMenuCheckboxGroup> = $props();
</script>

<DropdownMenuCheckboxGroup bind:ref bind:value data-slot="context-menu-checkbox-group" {...restProps} />
