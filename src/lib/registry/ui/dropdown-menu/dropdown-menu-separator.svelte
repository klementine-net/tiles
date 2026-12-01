<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { getMenuSize } from './context.js';

	/**
	 * DropdownMenuSeparator: a pause between groups of items, a 1px line in the cream edge inset to
	 * the items' words (the Select's separator).
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: DropdownMenuPrimitive.SeparatorProps = $props();

	const menu = getMenuSize();
</script>

<DropdownMenuPrimitive.Separator
	bind:ref
	data-slot="dropdown-menu-separator"
	data-size={menu.size}
	class={cn('h-px bg-cream-edge', menu.size === 'sm' ? 'mx-2.5 my-1' : 'mx-3 my-1.5', className)}
	{...restProps}
/>
