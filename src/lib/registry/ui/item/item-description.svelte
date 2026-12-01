<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * ItemDescription: the quiet line under the title, label type in ink 2, at most two lines: the
	 * current value („Aus“, „22:00 bis 07:00“), the address, the date. Name it in the control's
	 * `aria-describedby`. For a row whose last write failed, put an InputMessage `error` (full
	 * ink, a warning glyph) here instead, and a retry in ItemActions.
	 *
	 * @example
	 * <ItemDescription id="push-sub">Erinnerungen und Fragen von Planner</ItemDescription>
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
	data-slot="item-description"
	class={cn(
		'line-clamp-2 text-label font-medium text-pretty text-cream-ink-2 group-data-disabled/item:opacity-45',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
