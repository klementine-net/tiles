<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * CardMeta: the line above the title. A CardTime numeral and, on the same baseline, the when
	 * label in label type and the card's ink 2 („in 25 Min.“, „Morgen“). On an overdue card the
	 * when is a `signal` Badge („● Gestern“), never „N Std. überfällig“.
	 *
	 * @example
	 * <CardMeta><CardTime>14:30</CardTime>in 25 Min.</CardMeta>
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
	data-slot="card-meta"
	class={cn(
		'flex flex-wrap items-baseline gap-x-2 text-label text-(--card-ink2)',
		'transition-colors duration-(--dur-quick) ease-settle',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
