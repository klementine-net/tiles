<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * SelectValue: the chosen option's label inside the trigger, or the `placeholder` (ink 3)
	 * while nothing is chosen. Long labels end in an ellipsis; the trigger keeps its size. The
	 * label shown is the SelectItem's `label`.
	 *
	 * @example
	 * <SelectValue placeholder="Tag wählen" />
	 */
	let {
		ref = $bindable(null),
		class: className,
		placeholder,
		...restProps
	}: SelectPrimitive.ValueProps & {
		/** Shown in ink 3 while nothing is chosen. The consumer's copy. */
		placeholder?: string;
	} = $props();
</script>

<SelectPrimitive.Value
	bind:ref
	data-slot="select-value"
	{placeholder}
	class={cn('min-w-0 flex-1 truncate data-placeholder:text-cream-ink-3', className)}
	{...restProps}
/>
