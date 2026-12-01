<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/*
	 * The brand's illustration line: the glyph in the ground's ink, a little lighter than the
	 * interface's icons (Phosphor `light`, about 2px at this size), centred on one flat round
	 * colour patch (off-register read as broken, 2026-10-10). The patch is the family's strong step,
	 * so it shows on the ground and on a card, in light and dark.
	 */
	export const emptyMediaVariants = tv({
		base: 'relative mb-2 flex shrink-0 items-center justify-center',
		variants: {
			variant: {
				/** As given: an illustration, an Avatar, a stack of avatars. */
				default: '',
				/** A glyph over a patch. */
				icon: [
					'size-16 text-cream-ink',
					/* The glyph centred on its round patch. */
					"before:absolute before:inset-0 before:rounded-full before:bg-(--empty-patch) before:content-['']",
					"[&>svg]:relative [&>svg:not([class*='size-'])]:size-8"
				]
			},
			tint: {
				cream: '[--empty-patch:var(--cream-strong)]',
				butter: '[--empty-patch:var(--butter-strong)]',
				sky: '[--empty-patch:var(--sky-strong)]'
			}
		},
		defaultVariants: { variant: 'default', tint: 'cream' }
	});

	export type EmptyMediaVariant = VariantProps<typeof emptyMediaVariants>['variant'];
	export type EmptyMediaTint = VariantProps<typeof emptyMediaVariants>['tint'];
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import IconContext from 'phosphor-svelte/lib/IconContext';
	import { cn, type WithElementRef } from '#lib/utils.js';

	/**
	 * EmptyMedia: the picture above an empty state. `icon` draws a Phosphor glyph (40px, `light`
	 * weight unless the glyph sets its own) over a flat patch set off-register, in the `tint`
	 * family: `cream` (default), `butter` (the app speaking, e.g. nothing to do), `sky`. `default`
	 * renders its children as given (an illustration, avatars). Decorative: hidden from assistive
	 * tech, the title says it.
	 *
	 * @example
	 * <EmptyMedia variant="icon" tint="butter"><Coffee /></EmptyMedia>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		tint = 'cream',
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>, HTMLDivElement> & {
		variant?: EmptyMediaVariant;
		/** The patch behind an `icon`. */
		tint?: EmptyMediaTint;
	} = $props();
</script>

<div
	bind:this={ref}
	data-slot="empty-media"
	data-variant={variant}
	data-tint={variant === 'icon' ? tint : undefined}
	aria-hidden="true"
	class={cn(emptyMediaVariants({ variant, tint }), className)}
	{...restProps}
>
	{#if variant === 'icon'}
		<IconContext values={{ weight: 'light' }}>{@render children?.()}</IconContext>
	{:else}
		{@render children?.()}
	{/if}
</div>
