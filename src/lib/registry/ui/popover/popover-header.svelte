<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/** PopoverHeader: a PopoverTitle and its PopoverDescription, 2px apart. */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> = $props();
</script>

<div bind:this={ref} data-slot="popover-header" class={cn('flex flex-col gap-0.5', className)} {...restProps}>
	{@render children?.()}
</div>
