<script lang="ts">
	import { Toolbar as ToolbarPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';
	import { getToolbarGroup } from './context.js';
	import { toolbarItemClass } from './variants.js';

	/**
	 * ToolbarGroupItem: one toggle of a ToolbarGroup, in the Toggle's quiet look at the group's
	 * size: bare in ink 2 while off (a light recess on hover), pressed into the cream recess in
	 * full ink while on; in a segmented group, the key on the group's recess. Never colour alone: the recess gives it a shape, the ink deepens.
	 * Pressing dips it to 97%. An icon item needs an `aria-label`.
	 *
	 * @example
	 * <ToolbarGroupItem value="italic" aria-label="Kursiv"><TextItalic aria-hidden="true" /></ToolbarGroupItem>
	 */
	let { ref = $bindable(null), class: className, ...restProps }: ToolbarPrimitive.GroupItemProps =
		$props();

	const group = getToolbarGroup('ToolbarGroupItem');
</script>

<ToolbarPrimitive.GroupItem
	bind:ref
	data-slot="toolbar-group-item"
	data-size={group.size}
	data-variant={group.variant}
	class={cn(toolbarItemClass(group.size, group.variant), className)}
	{...restProps}
/>
