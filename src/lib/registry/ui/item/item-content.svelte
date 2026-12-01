<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * ItemContent: the words of a row, ItemTitle over ItemDescription, 2px apart. Takes the free
	 * width; long titles wrap rather than push the actions out.
	 *
	 * @example
	 * <ItemContent><ItemTitle>Ruhezeiten</ItemTitle><ItemDescription>22:00 bis 07:00</ItemDescription></ItemContent>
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
	data-slot="item-content"
	class={cn(
		'flex min-w-0 flex-1 flex-col gap-0.5',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
