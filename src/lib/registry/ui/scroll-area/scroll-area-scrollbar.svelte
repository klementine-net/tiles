<script lang="ts">
	import { ScrollArea as ScrollAreaPrimitive } from 'bits-ui';
	import { cn, type WithoutChild } from '#lib/utils.js';

	/**
	 * ScrollAreaScrollbar: one quiet scrollbar of a ScrollArea. No track, only the thumb: a 6px
	 * pill in ink 3 (at least 3:1 on the surfaces it sits on), inset 3px from the edge; under the
	 * pointer it widens to 8px, so it is easy to grab with a mouse. In forced colours it is drawn
	 * in CanvasText. Fades in
	 * (quick 140ms) when it appears. ScrollArea places these itself; use it directly only in a
	 * hand-built root.
	 *
	 * @example
	 * <ScrollAreaScrollbar orientation="horizontal" />
	 */
	let {
		ref = $bindable(null),
		class: className,
		orientation = 'vertical',
		children,
		...restProps
	}: WithoutChild<ScrollAreaPrimitive.ScrollbarProps> = $props();
</script>

<ScrollAreaPrimitive.Scrollbar
	bind:ref
	data-slot="scroll-area-scrollbar"
	{orientation}
	class={cn(
		'group/scrollbar z-10 flex touch-none p-0.75 select-none',
		'transition-opacity duration-(--dur-quick) ease-settle starting:opacity-0 data-[state=hidden]:opacity-0',
		/* 10px clear of the ends, so a thumb never runs into a rounded corner (radius 20). */
		orientation === 'vertical' && 'h-full w-3.5 py-2.5',
		orientation === 'horizontal' && 'h-3.5 flex-col px-2.5',
		className
	)}
	{...restProps}
>
	{@render children?.()}
	<ScrollAreaPrimitive.Thumb
		data-slot="scroll-area-thumb"
		class={cn(
			/* bits-ui sets the thumb's length inline; its thickness is the bar's inner 8px (flex-1). */
			'relative flex-1 rounded-full bg-cream-ink-3',
			'transition-[background-color,scale] duration-(--dur-quick) ease-settle',
			/* The thumb is an author background: keep it, in the system's text colour. */
			'forced-colors:bg-[CanvasText] forced-colors:forced-color-adjust-none',
			/* Drawn 8px, shown at 6px; widening is a scale, never a layout change. */
			orientation === 'vertical' && 'origin-right scale-x-75 group-hover/scrollbar:scale-x-100',
			orientation === 'horizontal' && 'origin-bottom scale-y-75 group-hover/scrollbar:scale-y-100'
		)}
	/>
</ScrollAreaPrimitive.Scrollbar>
