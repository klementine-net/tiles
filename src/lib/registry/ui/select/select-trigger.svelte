<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/**
	 * The trigger is the Input's well (one owner of that geometry: `inputVariants`), laid out as a
	 * row with the caret at the end. The native select wears the same classes, so the two are
	 * indistinguishable at rest.
	 *   default 48px, body type: a form field, beside an Input;
	 *   sm      40px, tab type: a compact choice in a toolbar or a settings row; 44px to touch.
	 *           (NativeSelect's `sm` keeps body type at the touch density: a real <select> under
	 *           16px makes iOS zoom on focus; the button trigger here opens no keyboard.)
	 */
	export const selectTriggerVariants = tv({
		base: [
			'flex items-center justify-between gap-2 text-start whitespace-nowrap select-none',
			'cursor-pointer data-disabled:cursor-not-allowed data-disabled:opacity-45',
			'[&_[data-slot=select-caret]]:shrink-0 [&_[data-slot=select-caret]]:text-cream-ink-2',
			/* a leading SelectIcon steps back with the placeholder */
			'data-placeholder:[&_[data-slot=select-icon]]:text-cream-ink-3'
		],
		variants: {
			size: {
				default: 'h-12 rounded-md pe-3.5 ps-4 [&_[data-slot=select-caret]]:size-4.5',
				sm: [
					'relative h-10 rounded-[calc(var(--spacing)*3)] pe-3 ps-3.5 text-tab',
					"before:absolute before:inset-x-0 before:-inset-y-0.5 before:content-['']",
					'[&_[data-slot=select-caret]]:size-4 [&_[data-slot=select-icon]_svg]:size-4.5'
				]
			}
		},
		defaultVariants: { size: 'default' }
	});

	export type SelectSize = VariantProps<typeof selectTriggerVariants>['size'];
</script>

<script lang="ts">
	import { Select as SelectPrimitive } from 'bits-ui';
	import CaretDown from 'phosphor-svelte/lib/CaretDown';
	import { inputVariants } from '#lib/registry/ui/input/index.js';
	import { cn } from '#lib/utils.js';

	/**
	 * SelectTrigger: the closed select, a recessed well like the Input with a caret at the end.
	 * Put a SelectValue inside, after an optional leading SelectIcon. `aria-invalid="true"` rings it in ink, as the Input. Pressing,
	 * Enter, Space or the arrow keys open it; typing a letter jumps to a matching option.
	 *
	 * Give it an `id` for the FieldLabel's `for`.
	 *
	 * @example
	 * <SelectTrigger id="wochenstart" class="w-56"><SelectValue placeholder="Tag wählen" /></SelectTrigger>
	 */
	let {
		ref = $bindable(null),
		class: className,
		size = 'default',
		children,
		...restProps
	}: SelectPrimitive.TriggerProps & { size?: SelectSize } = $props();
</script>

<SelectPrimitive.Trigger
	bind:ref
	data-slot="select-trigger"
	data-size={size}
	class={cn(inputVariants(), selectTriggerVariants({ size }), className)}
	{...restProps}
>
	{@render children?.()}
	<CaretDown data-slot="select-caret" aria-hidden="true" />
</SelectPrimitive.Trigger>
