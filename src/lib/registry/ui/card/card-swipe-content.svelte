<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import { getCardSwipe } from './context.js';

	/**
	 * CardSwipeContent: the layer that moves. Holds the Card; CardSwipe translates it under the
	 * finger (the `translate` property, nothing that triggers layout) above the under-layers.
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> = $props();

	const swipe = getCardSwipe('CardSwipeContent');

	$effect(() => {
		if (ref) return swipe.registerContent(ref);
	});
</script>

<div
	bind:this={ref}
	data-slot="card-swipe-content"
	class={cn('relative z-10 rounded-[inherit]', className)}
	{...restProps}
>
	{@render children?.()}
</div>
