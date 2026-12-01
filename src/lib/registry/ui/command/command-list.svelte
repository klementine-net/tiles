<script lang="ts">
	import { Command as CommandPrimitive, ScrollArea as ScrollAreaPrimitive } from 'bits-ui';
	import { ScrollAreaScrollbar } from '#lib/registry/ui/scroll-area/index.js';
	import { scrollEdges } from '#lib/registry/ui/scroll-fade/index.js';
	import { cn } from '#lib/utils.js';

	/**
	 * CommandList: the results under the field, scrolling past 384px (288 at the fine density) in
	 * a ScrollArea: the thin quiet thumb stands at its edge whenever there is more than fits, so
	 * the list says it scrolls. No hairline under the field: where the list runs under it (once
	 * scrolled) or past its foot, the edge fades out over 24px instead of being cut (the theme's
	 * `scroll-fade-y`), and the arrows keep the highlighted row clear of the fade. `class` goes on
	 * the element that scrolls (a max height: `max-h-60`).
	 *
	 * Keyboard: not a Tab stop (the field keeps focus, the arrows move the highlight and keep it in
	 * view), although it scrolls. Its name: the caller's `aria-label`, else the Command's `label`
	 * (the listbox points at the Command's hidden label); no default words.
	 */
	let {
		ref = $bindable(null),
		class: className,
		'aria-label': ariaLabel,
		children,
		...restProps
	}: CommandPrimitive.ListProps = $props();

	// Named by the Command's hidden label when the caller gives no aria-label (bits-ui's default
	// would be English).
	function named(node: HTMLElement) {
		if (ariaLabel) return;
		const label = node.closest('[data-command-root]')?.querySelector<HTMLElement>('[data-command-input-label]');
		if (label?.id && label.textContent?.trim()) node.setAttribute('aria-labelledby', label.id);
	}

	let atStart = $state(true);
	let atEnd = $state(true);

	// Not reactive input: read from the element whenever it scrolls or its results change.
	function edges(node: HTMLElement) {
		return scrollEdges(node, ({ start, end }) => {
			atStart = !start;
			atEnd = !end;
		});
	}
</script>

<CommandPrimitive.List bind:ref data-slot="command-list" {...restProps}>
	{#snippet child({ props })}
		<!-- The listbox holds the scroll area; the arrows keep the highlight in view (scrollIntoView) -->
		<div {...props} aria-label={ariaLabel} {@attach named}>
			<ScrollAreaPrimitive.Root type="auto" data-slot="command-list-scroll" class="relative overflow-hidden">
				<!-- tabindex -1: a scroller with nothing focusable inside would be a Tab stop of its own -->
				<ScrollAreaPrimitive.Viewport
					tabindex={-1}
					data-slot="command-list-viewport"
					data-at-start={atStart || undefined}
					data-at-end={atEnd || undefined}
					data-overflowing={!(atStart && atEnd) || undefined}
					data-scrollable={[!atStart && 'start', !atEnd && 'end'].filter(Boolean).join(' ') || undefined}
					class={cn(
						'max-h-[calc(var(--spacing)*96)] overscroll-contain px-1.5 pb-1.5 outline-none',
						/* the edge with more results beyond it fades; also pads the scroll for the arrows */
						'scroll-fade-y',
						/* while it scrolls, the rows end short of the thumb's 14px lane */
						'data-overflowing:pe-3.5',
						className
					)}
					{@attach edges}
				>
					{@render children?.()}
				</ScrollAreaPrimitive.Viewport>
				<ScrollAreaScrollbar orientation="vertical" />
			</ScrollAreaPrimitive.Root>
		</div>
	{/snippet}
</CommandPrimitive.List>
