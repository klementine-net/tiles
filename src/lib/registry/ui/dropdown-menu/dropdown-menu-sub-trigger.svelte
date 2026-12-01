<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import CaretRight from 'phosphor-svelte/lib/CaretRight';
	import { cn } from '#lib/utils.js';
	import { menuItemVariants } from './dropdown-menu-item.svelte';
	import { getMenuSize } from './context.js';

	/**
	 * DropdownMenuSubTrigger: an item that opens a sub-menu (resting the pointer on it, →, Enter or
	 * Space), with a caret in ink 3 at its end. It stays in the recess while its sub-menu is open.
	 */
	let {
		ref = $bindable(null),
		class: className,
		inset = false,
		children,
		...restProps
	}: DropdownMenuPrimitive.SubTriggerProps & {
		/** Indent a row without an icon to line up with rows that have one. */
		inset?: boolean;
	} = $props();

	const menu = getMenuSize();
</script>

<DropdownMenuPrimitive.SubTrigger
	bind:ref
	data-slot="dropdown-menu-sub-trigger"
	data-inset={inset || undefined}
	data-size={menu.size}
	class={cn(menuItemVariants({ size: menu.size, inset }), 'data-[state=open]:bg-cream-strong', className)}
	{...restProps}
>
	{@render children?.()}
	<CaretRight class="ms-auto size-4 text-cream-ink-3 rtl:rotate-180" aria-hidden="true" />
</DropdownMenuPrimitive.SubTrigger>
