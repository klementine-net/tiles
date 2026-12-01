<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import Check from 'phosphor-svelte/lib/Check';
	import Minus from 'phosphor-svelte/lib/Minus';
	import { cn, type WithoutChildrenOrChild } from '#lib/utils.js';
	import { menuItemMark, menuItemVariants } from './dropdown-menu-item.svelte';
	import { getMenuSize } from './context.js';

	/**
	 * DropdownMenuCheckboxItem: an on/off setting in a menu („Erledigte zeigen“). The check sits
	 * in the leading icon column, in ink; unchecked, the column stays empty. `bind:checked`.
	 * It closes the menu when chosen; pass `closeOnSelect={false}` for a menu of several settings.
	 *
	 * @example
	 * <DropdownMenuCheckboxItem bind:checked={showDone} closeOnSelect={false}>Erledigte zeigen</DropdownMenuCheckboxItem>
	 */
	let {
		ref = $bindable(null),
		checked = $bindable(false),
		indeterminate = $bindable(false),
		class: className,
		children: childrenProp,
		...restProps
	}: WithoutChildrenOrChild<DropdownMenuPrimitive.CheckboxItemProps> & {
		children?: Snippet;
	} = $props();

	const menu = getMenuSize();
</script>

<DropdownMenuPrimitive.CheckboxItem
	bind:ref
	bind:checked
	bind:indeterminate
	data-slot="dropdown-menu-checkbox-item"
	data-size={menu.size}
	class={cn(menuItemVariants({ size: menu.size, inset: true }), className)}
	{...restProps}
>
	{#snippet children({ checked, indeterminate })}
		<span class={cn('absolute grid size-5 place-items-center', menuItemMark[menu.size])} aria-hidden="true">
			{#if indeterminate}
				<Minus weight="bold" class="size-4.5" />
			{:else if checked}
				<Check weight="bold" class="size-4.5" />
			{/if}
		</span>
		{@render childrenProp?.()}
	{/snippet}
</DropdownMenuPrimitive.CheckboxItem>
