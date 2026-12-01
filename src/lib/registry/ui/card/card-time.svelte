<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * CardTime: the time numeral that leads a reminder, 26px, tabular, in the card's full ink.
	 * Pass `datetime` for machines; the text is what people read („17:00“).
	 *
	 * @example
	 * <CardTime datetime="2026-10-03T17:00">17:00</CardTime>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLElement>, HTMLElement> & { datetime?: string } = $props();
</script>

<time
	bind:this={ref}
	data-slot="card-time"
	class={cn(
		'text-numeral text-(--card-ink) tabular-nums transition-colors duration-(--dur-quick) ease-settle',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</time>
