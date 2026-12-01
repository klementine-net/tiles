<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import Check from 'phosphor-svelte/lib/Check';
	import { cn } from '#lib/utils.js';

	/**
	 * SelectItem: one option, 44px, body type. The highlighted option (pointer or arrow keys)
	 * sits in the sunk recess, and from the arrow keys it wears the focus ring too (keyboard
	 * modality, see installFocusModality; `Highlight` in forced colours); the chosen one carries a check at its end, in ink. `label` is what
	 * the trigger shows and what typing matches; children, when given, are the option's own
	 * rendering (a leading SelectIcon and the label, a label with a quieter hint, …), and receive
	 * `{ selected, highlighted }`.
	 *
	 * @example
	 * <SelectItem value="mo" label="Montag" />
	 * <SelectItem value="so" label="Sonntag" disabled />
	 */
	let {
		ref = $bindable(null),
		class: className,
		value,
		label,
		children: childrenProp,
		...restProps
	}: SelectPrimitive.ItemProps = $props();
</script>

<SelectPrimitive.Item
	bind:ref
	{value}
	{label}
	data-slot="select-item"
	class={cn(
		'relative flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-sm py-1 pe-9 ps-2.5 text-body pointer-coarse:min-h-11 text-cream-ink outline-none select-none',
		'data-highlighted:bg-cream-strong',
		/* from the arrow keys: the focus ring too; forced colours: Highlight (as menuHighlightRing) */
		'in-data-[modality=keyboard]:data-highlighted:outline-2 in-data-[modality=keyboard]:data-highlighted:outline-solid',
		'in-data-[modality=keyboard]:data-highlighted:outline-offset-2 in-data-[modality=keyboard]:data-highlighted:outline-focus',
		'forced-colors:data-highlighted:forced-color-adjust-none forced-colors:data-highlighted:bg-[Highlight] forced-colors:data-highlighted:text-[HighlightText] forced-colors:data-highlighted:[&_svg]:text-[HighlightText]',
		'data-disabled:cursor-not-allowed data-disabled:opacity-45',
		/* a SelectIcon sizes its own glyph */
		"[&_svg]:shrink-0 [&_svg:not([class*='size-']):not([data-slot=select-icon]_svg)]:size-4.5",
		className
	)}
	{...restProps}
>
	{#snippet children({ selected, highlighted })}
		{#if childrenProp}
			{@render childrenProp({ selected, highlighted })}
		{:else}
			<span class="truncate">{label || value}</span>
		{/if}
		{#if selected}
			<span class="absolute end-2.5 grid place-items-center" aria-hidden="true">
				<Check weight="bold" class="size-4.5" />
			</span>
		{/if}
	{/snippet}
</SelectPrimitive.Item>
