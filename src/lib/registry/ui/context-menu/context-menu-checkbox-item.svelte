<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuCheckboxItem } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuCheckboxItem: an on/off setting (a check in the icon column, in ink),
	 * `bind:checked`. Pass `closeOnSelect={false}` for a menu of several settings.
	 *
	 * @example
	 * <ContextMenuCheckboxItem bind:checked={showDone} closeOnSelect={false}>Erledigte zeigen</ContextMenuCheckboxItem>
	 */
	let {
		ref = $bindable(null),
		checked = $bindable(false),
		indeterminate = $bindable(false),
		...restProps
	}: ComponentProps<typeof DropdownMenuCheckboxItem> = $props();
</script>

<DropdownMenuCheckboxItem bind:ref bind:checked bind:indeterminate data-slot="context-menu-checkbox-item" {...restProps} />
