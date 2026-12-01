<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * ItemHeader: a full-width line above the row's media and words (a picture, a date and its
	 * status), its ends pushed apart.
	 *
	 * @example
	 * <ItemHeader><span>Okt. 2026</span><Badge>Bezahlt</Badge></ItemHeader>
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
	data-slot="item-header"
	class={cn(
		'flex basis-full items-center justify-between gap-2',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
