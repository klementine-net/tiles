<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import { DropdownMenuShortcut } from '#lib/registry/ui/dropdown-menu/index.js';

	/**
	 * ContextMenuShortcut: the keys for an item, at its end, as Kbd caps you put inside (keys
	 * while the row is highlighted). Visual only: name the shortcut on the item with
	 * `aria-keyshortcuts`.
	 *
	 * @example
	 * <ContextMenuItem aria-keyshortcuts="Meta+Z">Rückgängig<ContextMenuShortcut><Kbd>⌘</Kbd><Kbd>Z</Kbd></ContextMenuShortcut></ContextMenuItem>
	 */
	let {
		ref = $bindable(null),
		...restProps
	}: ComponentProps<typeof DropdownMenuShortcut> = $props();
</script>

<DropdownMenuShortcut bind:ref data-slot="context-menu-shortcut" {...restProps} />
