<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * SelectSeparator: a pause between groups of options, a 1px line in the cream edge, inset to
	 * the options' text. Decorative (hidden from assistive tech; the groups carry the structure).
	 */
	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<div
	bind:this={ref}
	data-slot="select-separator"
	aria-hidden="true"
	class={cn('mx-3 my-1.5 h-px bg-cream-edge', className)}
	{...restProps}
></div>
