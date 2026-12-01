<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * CardAction: the slot at the end of the card, centred on its height. Made for the done
	 * circle (Checkbox, 44px hit area); a quiet icon Button fits too („Wiederherstellen“).
	 * Pointer-downs that start here still swipe the card when it is in a CardSwipe; the tap that
	 * ends a swipe never reaches the control.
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
	data-slot="card-action"
	class={cn('flex shrink-0 items-center self-center', className)}
	{...restProps}
>
	{@render children?.()}
</div>
