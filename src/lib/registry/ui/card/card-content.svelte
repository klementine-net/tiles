<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * CardContent: the words of a card, stacked: CardMeta, CardTitle, CardSub, in that order and
	 * each optional. Takes the free width; long titles wrap rather than push the action out.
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
	data-slot="card-content"
	class={cn('flex min-w-0 flex-col', className)}
	{...restProps}
>
	{@render children?.()}
</div>
