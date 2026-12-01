<script lang="ts">
	import { ScrollArea as ScrollAreaPrimitive } from 'bits-ui';
	import { scrollFade } from '#lib/registry/ui/scroll-fade/index.js';
	import { cn, type WithoutChild } from '#lib/utils.js';
	import Scrollbar from './scroll-area-scrollbar.svelte';

	/**
	 * ScrollArea: a region that scrolls inside a fixed frame (give it a height or a max height):
	 * a list in a popover, the lines of a long note, a wide table on a phone. Scrolling stays
	 * native (wheel, touch, keyboard); only the scrollbar is drawn, thin and quiet (see
	 * ScrollAreaScrollbar), and it shows on hover or while scrolling, then fades 600ms after
	 * (`type` hover, default; `scroll`, `auto`, `always`).
	 *
	 * `orientation`: `vertical` (default), `horizontal` or `both`. The viewport is focusable for
	 * the keyboard when nothing inside is; its ring sits inside the frame. Name the region
	 * (`aria-label`) when it is a landmark of its own.
	 *
	 * `fade` (default false): the top and bottom edge with more content beyond it fade out over
	 * 24px (the theme's `scroll-fade-y`, driven by `scrollFade()`); an edge at the end of the
	 * content stays sharp. A row reached by the keyboard is scrolled clear of the fade. The frame
	 * then draws the viewport's focus ring (the mask would erase it at the faded edges). Vertical
	 * only. Give the content at least 4px of padding so the first and last rows' rings are whole.
	 *
	 * @example
	 * <ScrollArea class="h-72 rounded-lg bg-card shadow-line">…</ScrollArea>
	 * <ScrollArea fade class="h-72 rounded-lg bg-card shadow-line">…</ScrollArea>
	 * <ScrollArea orientation="horizontal" class="w-full">…</ScrollArea>
	 */
	let {
		ref = $bindable(null),
		viewportRef = $bindable(null),
		class: className,
		orientation = 'vertical',
		fade = false,
		children,
		...restProps
	}: WithoutChild<ScrollAreaPrimitive.RootProps> & {
		/** Which scrollbars to draw. */
		orientation?: 'vertical' | 'horizontal' | 'both';
		/** Fade the top and bottom edge that has more content beyond it. Default false. */
		fade?: boolean;
		/** The element that scrolls, for `scrollTo` and scroll listeners. */
		viewportRef?: HTMLElement | null;
	} = $props();
</script>

<ScrollAreaPrimitive.Root
	bind:ref
	data-slot="scroll-area"
	data-fade={fade || undefined}
	class={cn(
		'relative overflow-hidden',
		/* With the fade, the frame draws the viewport's ring: inside its edge, outside the mask. */
		fade && [
			'after:pointer-events-none after:absolute after:inset-0 after:z-20 after:rounded-[inherit] after:outline-2 after:-outline-offset-2 after:outline-transparent',
			'has-[>[data-slot=scroll-area-viewport]:focus-visible:not([data-quiet-focus])]:after:outline-focus'
		],
		className
	)}
	{...restProps}
>
	<ScrollAreaPrimitive.Viewport
		bind:ref={viewportRef}
		data-slot="scroll-area-viewport"
		class={cn(
			'size-full rounded-[inherit] focus-visible:outline-offset-[-2px]',
			fade && 'scroll-fade-y focus-visible:outline-transparent'
		)}
		{@attach fade && scrollFade()}
	>
		{@render children?.()}
	</ScrollAreaPrimitive.Viewport>
	{#if orientation === 'vertical' || orientation === 'both'}
		<Scrollbar orientation="vertical" />
	{/if}
	{#if orientation === 'horizontal' || orientation === 'both'}
		<Scrollbar orientation="horizontal" />
	{/if}
	<ScrollAreaPrimitive.Corner />
</ScrollAreaPrimitive.Root>
