<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuRadioGroup } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuRadioGroup: pick one of a few ContextMenuRadioItems, `bind:value`. Name it with a
	 * ContextMenuGroupHeading inside.
	 *
	 * @example
	 * <ContextMenuRadioGroup bind:value={density}>
	 *   <ContextMenuGroupHeading inset>Dichte</ContextMenuGroupHeading>
	 *   <ContextMenuRadioItem value="touch">Großzügig</ContextMenuRadioItem>
	 * </ContextMenuRadioGroup>
	 */
	let {
		ref = $bindable(null),
		value = $bindable(''),
		...restProps
	}: ComponentProps<typeof DropdownMenuRadioGroup> = $props();
</script>

<DropdownMenuRadioGroup bind:ref bind:value data-slot="context-menu-radio-group" {...restProps} />
