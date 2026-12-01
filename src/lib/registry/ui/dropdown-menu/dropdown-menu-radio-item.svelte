<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.js';
	import { menuItemMark, menuItemVariants } from './dropdown-menu-item.svelte';
	import { getMenuSize } from './context.js';

	/**
	 * DropdownMenuRadioItem: one choice in a DropdownMenuRadioGroup. The chosen one carries a
	 * drawn ink dot in the leading icon column (a check would read as a checkbox).
	 *
	 * @example
	 * <DropdownMenuRadioItem value="titel">Titel</DropdownMenuRadioItem>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children: childrenProp,
		...restProps
	}: WithoutChildrenOrChild<DropdownMenuPrimitive.RadioItemProps> & {
		children?: Snippet;
	} = $props();

	const menu = getMenuSize();
</script>

<DropdownMenuPrimitive.RadioItem
	bind:ref
	data-slot="dropdown-menu-radio-item"
	data-size={menu.size}
	class={cn(menuItemVariants({ size: menu.size, inset: true }), className)}
	{...restProps}
>
	{#snippet children({ checked })}
		<span class={cn('absolute grid size-5 place-items-center', menuItemMark[menu.size])} aria-hidden="true">
			{#if checked}<span class="size-2 rounded-full bg-current"></span>{/if}
		</span>
		{@render childrenProp?.()}
	{/snippet}
</DropdownMenuPrimitive.RadioItem>
