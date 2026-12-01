<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { dialogVariants } from './dialog-variants.js';

	/** DialogHeader: the title and its description, 6px apart. Keeps clear of a DialogCloseButton. */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> = $props();
</script>

<div bind:this={ref} data-slot="dialog-header" class={cn(dialogVariants().header(), className)} {...restProps}>
	{@render children?.()}
</div>
