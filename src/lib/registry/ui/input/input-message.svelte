<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/**
	 * Two kinds, mutually exclusive: a hint (quiet ink 2) or an error (full ink, a warning glyph).
	 * The error is never red and never floods the field: the ring and one sentence carry it.
	 * Render either in the same place, so swapping hint → error never moves the form.
	 */
	export const inputMessageVariants = tv({
		base: [
			'flex items-start gap-1.5 text-label font-medium',
			/* Arrives with a 4px rise and a fade; reduced motion keeps only the fade. */
			'transition-[opacity,translate] duration-(--dur-base) ease-settle starting:opacity-0 motion-safe:starting:translate-y-1'
		],
		variants: {
			variant: {
				hint: 'text-cream-ink-2',
				error: 'text-cream-ink'
			}
		},
		defaultVariants: { variant: 'hint' }
	});

	export type InputMessageVariant = VariantProps<typeof inputMessageVariants>['variant'];
</script>

<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import WarningCircle from 'phosphor-svelte/lib/WarningCircle';
	import { cn } from '#lib/utils.js';

	/**
	 * InputMessage: the line under a field. `hint` (default) explains; `error` says what to fix,
	 * in full ink with a warning glyph, and is announced politely (`role="status"` is the caller's
	 * choice; `aria-describedby` on the field is required either way). Copy comes from the caller.
	 *
	 * @example
	 * <InputMessage id="titel-msg" variant={invalid ? 'error' : 'hint'}>
	 *   {invalid ? 'Bitte gib einen Titel ein.' : 'Kurz und klar reicht.'}
	 * </InputMessage>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'hint',
		children,
		...restProps
	}: HTMLAttributes<HTMLParagraphElement> & {
		ref?: HTMLParagraphElement | null;
		variant?: InputMessageVariant;
	} = $props();
</script>

<p
	bind:this={ref}
	data-slot="input-message"
	data-variant={variant}
	class={cn(inputMessageVariants({ variant }), className)}
	{...restProps}
>
	{#if variant === 'error'}
		<WarningCircle size={16} weight="fill" aria-hidden="true" class="shrink-0" />
	{/if}
	<span>{@render children?.()}</span>
</p>
