<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import CaretUp from 'phosphor-svelte/lib/CaretUp';
	import { cn } from '#lib/utils.js';

	/**
	 * SelectScrollUpButton: shown only while the list can scroll up; resting the pointer on
	 * it scrolls. Decorative for assistive tech (the arrow keys reach every option).
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: SelectPrimitive.ScrollUpButtonProps = $props();
</script>

<SelectPrimitive.ScrollUpButton
	bind:ref
	data-slot="select-scroll-up-button"
	class={cn('flex h-6 shrink-0 cursor-default items-center justify-center text-cream-ink-2', className)}
	{...restProps}
>
	<CaretUp class="size-4" aria-hidden="true" />
</SelectPrimitive.ScrollUpButton>
