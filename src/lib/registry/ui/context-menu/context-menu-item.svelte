<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuItem } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuItem: one action, the DropdownMenuItem itself (44px, body type, a leading Phosphor
	 * icon in ink 2, the sunk recess when highlighted). `inset` lines a row without an icon up with
	 * rows that have one; `disabled` dims it and skips it with the keys. Choosing it fires
	 * `onSelect` and closes the menu.
	 *
	 * @example
	 * <ContextMenuItem onSelect={open}><ArrowSquareOut aria-hidden="true" />Eintrag öffnen</ContextMenuItem>
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: ComponentProps<typeof DropdownMenuItem> = $props();
</script>

<DropdownMenuItem bind:ref data-slot="context-menu-item" {...restProps} />
