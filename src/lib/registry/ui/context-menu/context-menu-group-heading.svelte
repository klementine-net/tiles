<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuGroupHeading } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuGroupHeading: the name of a group (label type, ink 2), labelling it for assistive
	 * tech. `inset` lines it up with items that have an icon or a mark. Not selectable.
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: ComponentProps<typeof DropdownMenuGroupHeading> = $props();
</script>

<DropdownMenuGroupHeading bind:ref data-slot="context-menu-group-heading" {...restProps} />
