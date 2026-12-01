<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * EmptyTitle: the headline (22px, balanced over its lines) in full ink. Written as relief
	 * rather than absence („Nichts, woran du denken musst.“). It is a plain block; where the page
	 * outline needs a heading, pass `role="heading"` and `aria-level`.
	 *
	 * @example
	 * <EmptyTitle role="heading" aria-level={2}>Der Papierkorb ist leer.</EmptyTitle>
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
	data-slot="empty-title"
	class={cn('max-w-72 text-headline text-balance text-cream-ink', className)}
	{...restProps}
>
	{@render children?.()}
</div>
