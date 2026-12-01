<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * CardSub: the line under the title of a task without a time: its day („Morgen“), or on an
	 * overdue task the `signal` Badge with the day it was due. Label type, the card's ink 2.
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLParagraphElement>, HTMLParagraphElement> = $props();
</script>

<p
	bind:this={ref}
	data-slot="card-sub"
	class={cn(
		'mt-1 flex flex-wrap items-center gap-x-2 text-label text-(--card-ink2)',
		'transition-colors duration-(--dur-quick) ease-settle',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</p>
