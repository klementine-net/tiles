<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/*
	 * A rule is the surface's own edge colour (--separator), 1px, never darker; a word on it
	 * (--separator-ink) is the surface's quietest ink: it divides a layout (a sidebar
	 * from its content, a group of settings from the next), it never frames an entry. Lists keep
	 * their rows apart with space, not lines.
	 */
	export const separatorVariants = tv({
		base: [
			'shrink-0 bg-(--separator)',
			'data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full',
			'data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch'
		],
		variants: {
			surface: {
				/** On a card or the ground. */
				default: '[--separator:var(--cream-edge)] [--separator-ink:var(--cream-ink3)]',
				/* sky and butter have no ink 3: their word takes ink 2, the quietest they have. */
				sky: '[--separator:var(--sky-edge)] [--separator-ink:var(--sky-ink2)]',
				butter: '[--separator:var(--butter-edge)] [--separator-ink:var(--butter-ink2)]',
				/** Inside a charcoal block: its sunk step, the quietest line that still shows. */
				charcoal: '[--separator:var(--charcoal-sunk)] [--separator-ink:var(--charcoal-ink2)]'
			}
		},
		defaultVariants: { surface: 'default' }
	});

	export type SeparatorSurface = VariantProps<typeof separatorVariants>['surface'];
</script>

<script lang="ts">
	import { Separator as SeparatorPrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * Separator: a 1px layout rule (bits-ui Separator) in the family's edge colour: between the
	 * sections of a page or a sidebar and its content. Not for meta (that is Middot) and not
	 * between list rows (rows are kept apart by space; hairline lists are out).
	 *
	 * `orientation` horizontal (default, full width) or vertical (stretches to the row's height).
	 * With children (horizontal only) it becomes a labelled pause: a short word centred on the rule
	 * („oder“), label type in the surface's quietest ink (ink 3; ink 2 on sky, butter, charcoal). The one owner of that look; FieldSeparator uses it.
	 * `surface` re-tints it for a sky, butter or charcoal block. Decorative by default (hidden
	 * from assistive tech); pass `decorative={false}` where the split carries meaning.
	 *
	 * @example
	 * <Separator class="my-6" />
	 * <Separator>oder</Separator>
	 * <div class="flex h-6 items-center gap-3">Konto<Separator orientation="vertical" />Rechnungen</div>
	 */
	let {
		ref = $bindable(null),
		class: className,
		orientation = 'horizontal',
		decorative = true,
		surface = 'default',
		children,
		...restProps
	}: SeparatorPrimitive.RootProps & { surface?: SeparatorSurface } = $props();
</script>

{#if children && orientation === 'horizontal'}
	<div
		bind:this={ref}
		data-slot="separator"
		data-surface={surface}
		data-labelled=""
		role={decorative ? 'none' : 'separator'}
		class={cn(
			separatorVariants({ surface }),
			'flex h-auto items-center gap-3 bg-transparent text-label font-medium text-(--separator-ink)',
			"before:h-px before:flex-1 before:bg-(--separator) before:content-[''] after:h-px after:flex-1 after:bg-(--separator) after:content-['']",
			className
		)}
		{...restProps}
	>
		{@render children()}
	</div>
{:else}
	<SeparatorPrimitive.Root
		bind:ref
		data-slot="separator"
		data-surface={surface}
		{orientation}
		{decorative}
		class={cn(separatorVariants({ surface }), className)}
		{...restProps}
	/>
{/if}
