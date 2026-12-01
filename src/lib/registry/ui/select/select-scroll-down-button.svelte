<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import { cn } from '#lib/utils.js';

	/**
	 * SelectScrollDownButton: shown only while the list can scroll down; resting the pointer on
	 * it scrolls. Decorative for assistive tech (the arrow keys reach every option).
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: SelectPrimitive.ScrollDownButtonProps = $props();
</script>

<SelectPrimitive.ScrollDownButton
	bind:ref
	data-slot="select-scroll-down-button"
	class={cn('flex h-6 shrink-0 cursor-default items-center justify-center text-cream-ink-2', className)}
	{...restProps}
>
	<CaretDown class="size-4" aria-hidden="true" />
</SelectPrimitive.ScrollDownButton>
