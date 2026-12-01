<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { getMenuSize } from './context.js';

	/**
	 * DropdownMenuLabel: words at the top of a menu that are not an action and name no group, e.g.
	 * who is signed in (a name over a quieter address). Body type in ink (tab type at sm) with room around it; put
	 * quieter lines in your own `text-label text-cream-ink-2`. For a group's name,
	 * DropdownMenuGroupHeading.
	 *
	 * @example
	 * <DropdownMenuLabel>Ada Lovelace<span class="block text-label text-cream-ink-2">ada@example.com</span></DropdownMenuLabel>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> = $props();

	const menu = getMenuSize();
</script>

<div
	bind:this={ref}
	data-slot="dropdown-menu-label"
	data-size={menu.size}
	class={cn(
		'font-semibold text-cream-ink',
		menu.size === 'sm' ? 'px-2 pt-2 pb-1 text-tab' : 'px-2.5 pt-2 pb-1.5 text-body',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
