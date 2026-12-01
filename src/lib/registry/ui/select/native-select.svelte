<script lang="ts">
	import type { HTMLSelectAttributes } from 'svelte/elements';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import { inputVariants, userInvalid } from '#lib/registry/ui/input/index.js';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { selectTriggerVariants, type SelectSize } from './select-trigger.svelte';

	/**
	 * NativeSelect: the platform's own `<select>` in the SelectTrigger's clothes (the same well,
	 * caret and sizes), so the two look the same at rest. Choose it where the platform picker is
	 * the better tool: long lists on a phone (the wheel), a form that must work before scripts
	 * load. Choose Select where the options need their own rendering or the list must match the
	 * system's look.
	 *
	 * `class` sizes the wrapper (the caret sits at its end); everything else goes to the
	 * `<select>`, including `id`, `aria-invalid` and `bind:value`. Without an `aria-invalid` of
	 * yours, a `required` select left on an empty option rings once a submit was tried, and
	 * `aria-invalid` follows (as the Input).
	 *
	 * `size="sm"` keeps 16px type at the touch density (iOS Safari zooms into a smaller select on
	 * focus) and steps down to tab type only at the fine density.
	 *
	 * @example
	 * <NativeSelect id="wochenstart" bind:value>
	 *   <NativeSelectOption value="mo">Montag</NativeSelectOption>
	 * </NativeSelect>
	 */
	let {
		ref = $bindable(null),
		value = $bindable(),
		class: className,
		size = 'default',
		children,
		...restProps
	}: WithElementRef<Omit<HTMLSelectAttributes, 'size'>, HTMLSelectElement> & {
		size?: SelectSize;
	} = $props();
</script>

<div
	data-slot="native-select-wrapper"
	data-size={size}
	class={cn('relative w-full has-[select:disabled]:opacity-45', className)}
>
	<select
		bind:this={ref}
		bind:value
		data-slot="native-select"
		data-size={size}
		class={cn(
			inputVariants(),
			selectTriggerVariants({ size }),
			'w-full appearance-none disabled:opacity-100',
			/* never under 16px where a finger and a phone keyboard may be: iOS zooms on focus */
			size === 'sm' ? 'pe-8 text-body fine:text-tab' : 'pe-11'
		)}
		{@attach restProps['aria-invalid'] === undefined ? userInvalid : undefined}
		{...restProps}
	>
		{@render children?.()}
	</select>
	<CaretDown
		aria-hidden="true"
		class={cn(
			'pointer-events-none absolute top-1/2 -translate-y-1/2 text-cream-ink-2',
			size === 'sm' ? 'end-3 size-4' : 'end-3.5 size-4.5'
		)}
	/>
</div>
