<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * PopoverTitle: what the popover is for, in body type, semibold (tab type in a `size="sm"`
	 * PopoverContent). Give it an `id` and point the
	 * PopoverContent's `aria-labelledby` at it.
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> = $props();
</script>

<div
	bind:this={ref}
	data-slot="popover-title"
	class={cn('text-body font-semibold text-balance text-cream-ink group-data-[size=sm]/popover-content:text-tab', className)}
	{...restProps}
>
	{@render children?.()}
</div>
