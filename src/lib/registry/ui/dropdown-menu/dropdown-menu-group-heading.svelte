<script lang="ts">
	import { DropdownMenu as DropdownMenuPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { getMenuSize } from './context.js';

	/**
	 * DropdownMenuGroupHeading: the name of a DropdownMenuGroup, RadioGroup or CheckboxGroup (it
	 * labels the group for assistive tech), in label type and ink 2, in line with the items' words
	 * (`inset` when they have icons or marks). Not selectable.
	 */
	let {
		ref = $bindable(null),
		class: className,
		inset = false,
		...restProps
	}: DropdownMenuPrimitive.GroupHeadingProps & {
		/** Line up with items that have an icon or a mark. */
		inset?: boolean;
	} = $props();

	const menu = getMenuSize();
</script>

<DropdownMenuPrimitive.GroupHeading
	bind:ref
	data-slot="dropdown-menu-group-heading"
	data-inset={inset || undefined}
	data-size={menu.size}
	class={cn(
		'text-label text-cream-ink-2',
		menu.size === 'sm' ? 'px-2 pt-2 pb-0.5 data-inset:ps-8' : 'px-2.5 pt-2.5 pb-1 data-inset:ps-9.5',
		className
	)}
	{...restProps}
/>
