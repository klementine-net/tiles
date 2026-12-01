<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * SelectIcon: a leading glyph, in a SelectTrigger before the SelectValue or in a SelectItem
	 * before its label. Sized and coloured like the other leading icons (menu and command items):
	 * 20px in ink 2 (18px in an `sm` trigger); in a trigger that still shows its placeholder it
	 * steps back to ink 3 with the words. Decorative (the label carries the meaning).
	 *
	 * To show the chosen option's glyph in the trigger, put a `Swap` inside with one `SwapItem` per
	 * option, `active` for the chosen one: the glyphs then turn into each other with the Swap's
	 * blur (base 220ms) instead of jumping.
	 *
	 * @example
	 * <SelectTrigger aria-label="Erscheinungsbild">
	 *   <SelectIcon><Palette /></SelectIcon>
	 *   <SelectValue placeholder="Erscheinungsbild wählen" />
	 * </SelectTrigger>
	 * …
	 * <SelectItem value="dunkel" label="Dunkel">
	 *   <SelectIcon><Moon /></SelectIcon>
	 *   <span class="truncate">Dunkel</span>
	 * </SelectItem>
	 */
	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLSpanElement>> = $props();
</script>

<span
	bind:this={ref}
	data-slot="select-icon"
	aria-hidden="true"
	class={cn(
		'inline-flex shrink-0 items-center justify-center text-cream-ink-2 transition-colors duration-(--dur-quick) ease-settle [&_svg]:size-5 [&_svg]:shrink-0',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</span>
