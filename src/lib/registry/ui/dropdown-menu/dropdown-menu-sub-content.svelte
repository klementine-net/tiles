<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import { floatingSurface } from '#lib/registry/ui/popover/index.js';
	import { scrollFade } from '#lib/registry/ui/scroll-fade/index.js';
	import { cn } from '#lib/utils.js';
	import { menuSurfaceVariants, menuViewportVariants } from './dropdown-menu-content.svelte';
	import { getMenuSize } from './context.js';

	/**
	 * DropdownMenuSubContent: the sub-menu, the same surface beside its trigger, at its menu's size:
	 * 4px clear of the menu, its first item level with the trigger. It grows out of the trigger like the menu. ←
	 * or Escape closes it and returns to the trigger. It keeps 8px inside the screen's edges
	 * (`collisionPadding`): where the right has no room it opens to the left. When it scrolls, the
	 * edge with more items beyond it fades, as in the menu.
	 */
	let {
		ref = $bindable(null),
		class: className,
		sideOffset,
		align = 'start',
		alignOffset,
		collisionPadding = 8,
		children,
		...restProps
	}: DropdownMenuPrimitive.SubContentProps = $props();

	const menu = getMenuSize();
	// Clear of the menu by 4px past its padding; the first item level with the trigger.
	const pad = $derived(menu.size === 'sm' ? 4 : 6);
</script>

<DropdownMenuPrimitive.SubContent
	bind:ref
	data-slot="dropdown-menu-sub-content"
	data-size={menu.size}
	sideOffset={sideOffset ?? pad + 4}
	{align}
	alignOffset={alignOffset ?? -pad}
	{collisionPadding}
	class={cn(
		floatingSurface,
		'min-w-0',
		menuSurfaceVariants({ size: menu.size }),
		'max-h-(--bits-menu-content-available-height) origin-(--bits-menu-content-transform-origin)',
		className
	)}
	{...restProps}
>
	<div data-slot="dropdown-menu-sub-viewport" class={menuViewportVariants({ size: menu.size })} {@attach scrollFade()}>
		{@render children?.()}
	</div>
</DropdownMenuPrimitive.SubContent>
