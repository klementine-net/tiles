<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	export const itemMediaVariants = tv({
		base: 'flex shrink-0 items-center justify-center group-data-disabled/item:opacity-45 group-data-[size=compact]/item:[&_svg:not([class*=size-])]:size-4.5',
		variants: {
			variant: {
				/** A 22px glyph in ink 2, lined up with the words (an action row's Trash, SignOut). */
				default: "text-cream-ink-2 [&_svg:not([class*='size-'])]:size-5.5",
				/** A glyph on a 40px recessed tile (the row's own family's recess, one step down). */
				icon: "size-10 rounded-sm bg-(--item-tile) text-cream-ink [&_svg:not([class*='size-'])]:size-5",
				/** A 40px rounded picture: put an `<img alt="">` inside. For a person, use Avatar in `default`. */
				image: 'size-10 overflow-hidden rounded-sm bg-(--item-tile) [&_img]:size-full [&_img]:object-cover'
			}
		},
		defaultVariants: { variant: 'default' }
	});

	export type ItemMediaVariant = VariantProps<typeof itemMediaVariants>['variant'];
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * ItemMedia: what leads a row: a glyph (`default`), a glyph on a recessed tile (`icon`) or a
	 * picture (`image`). An Avatar goes in `default`. Centred on the row. Glyphs are decorative:
	 * give them `aria-hidden="true"`; the title names the row.
	 *
	 * @example
	 * <ItemMedia><Trash aria-hidden="true" /></ItemMedia>
	 * <ItemMedia variant="icon"><Bell aria-hidden="true" /></ItemMedia>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> & {
		variant?: ItemMediaVariant;
	} = $props();
</script>

<div
	bind:this={ref}
	data-slot="item-media"
	data-variant={variant}
	class={cn(itemMediaVariants({ variant }), className)}
	{...restProps}
>
	{@render children?.()}
</div>
