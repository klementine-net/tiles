<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * CardTitle: the entry's words, 17px/500 in the card's full ink. Long words hyphenate at a
	 * real syllable (hyphens: auto, at least 4 letters on each side of the break, only in words of
	 * 10+ letters: no „in-klusive“, „Um-zugs“) and break without a hyphen only where no dictionary
	 * point fits, never overflow. Hyphenation needs the text's language: `lang` defaults to `de`
	 * (Planner's language); pass another for other content. Add `truncate` where one line is the
	 * rule (the „Jetzt“ card). Give it an `id` and point the done circle's `aria-labelledby` at it.
	 */
	let {
		ref = $bindable(null),
		class: className,
		lang = 'de',
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLParagraphElement>, HTMLParagraphElement> = $props();
</script>

<p
	bind:this={ref}
	data-slot="card-title"
	{lang}
	class={cn(
		'text-title text-(--card-ink) hyphens-auto [hyphenate-limit-chars:10_4_4] [overflow-wrap:break-word]',
		'transition-colors duration-(--dur-quick) ease-settle',
		/* Under a meta line: 2px, so the numeral and the title read as one block. */
		'[[data-slot=card-meta]+&]:mt-0.5',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</p>
