<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * SelectGroupHeading: the name of a SelectGroup, in label type and ink 2, aligned with the
	 * options' text. Not selectable.
	 *
	 * @example
	 * <SelectGroupHeading>Werktage</SelectGroupHeading>
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: SelectPrimitive.GroupHeadingProps = $props();
</script>

<SelectPrimitive.GroupHeading
	bind:ref
	data-slot="select-group-heading"
	class={cn('px-3 pt-2.5 pb-1.5 text-label text-cream-ink-2', className)}
	{...restProps}
/>
