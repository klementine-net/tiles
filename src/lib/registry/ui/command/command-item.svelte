<script lang="ts" module>
	/*
	 * A result row, the DropdownMenu's row: 44px, body type, a leading Phosphor icon in ink 2, the
	 * sunk recess while highlighted (at once: moving through results never animates). From the
	 * arrow keys the highlighted row wears the focus ring too (keyboard modality: DOM focus stays
	 * in the field, so this is the only visible focus); forced colours: Highlight. As the
	 * DropdownMenu's menuHighlightRing.
	 */
	export const commandItemClasses = [
		'relative flex min-h-8 w-full cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-1 text-start text-body pointer-coarse:min-h-11 text-cream-ink outline-none select-none',
		'data-selected:bg-cream-strong',
		'in-data-[modality=keyboard]:data-selected:outline-2 in-data-[modality=keyboard]:data-selected:outline-solid',
		'in-data-[modality=keyboard]:data-selected:outline-offset-2 in-data-[modality=keyboard]:data-selected:outline-focus',
		'forced-colors:data-selected:forced-color-adjust-none forced-colors:data-selected:bg-[Highlight] forced-colors:data-selected:text-[HighlightText] forced-colors:data-selected:[&_svg]:text-[HighlightText]',
		'data-disabled:cursor-not-allowed data-disabled:opacity-45',
		"[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5 [&>svg]:text-cream-ink-2"
	];
</script>

<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * CommandItem: one result. A leading icon (Phosphor, `aria-hidden`) in ink 2, the words, and
	 * at its end a quieter detail or a CommandShortcut. It matches on its text, or on `value` and
	 * `keywords` when given (give a `value` when two items read alike). Enter or a press fires
	 * `onSelect`.
	 *
	 * @example
	 * <CommandItem value="zahnarzt" keywords={['Arzt', 'Termin']} onSelect={open}>
	 *   <Phone aria-hidden="true" />Zahnarzt anrufen
	 * </CommandItem>
	 */
	let { ref = $bindable(null), class: className, ...restProps }: CommandPrimitive.ItemProps = $props();
</script>

<CommandPrimitive.Item
	bind:ref
	data-slot="command-item"
	class={cn(commandItemClasses, className)}
	{...restProps}
/>
