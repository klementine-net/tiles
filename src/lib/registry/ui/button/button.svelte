<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/*
	 * Press: the button gives a little (scale 0.97), in fast (press 80ms) and out a touch slower
	 * (quick 140ms), ease-out. Only while it can act: not disabled (natively, or
	 * `focusableWhenDisabled`), not busy. Reduced motion: no scale.
	 * Tailwind v4's scale utilities write the individual `scale` property, not `transform`, so that
	 * is what the transition lists.
	 * Every hover and press modifier below carries `not-data-soft-disabled:`, so a disabled button
	 * that keeps focus (`data-soft-disabled`) answers neither, as a natively disabled one. They
	 * gate on `not-disabled:` rather than `enabled:`, so a link that wears `buttonVariants` (an
	 * invoice's PDF, a back link) answers hover and press too: `:enabled` never matches an `<a>`.
	 */
	const PRESS = 'motion-safe:not-disabled:not-aria-busy:not-data-soft-disabled:active:scale-[0.97]';
	const HOVER = 'not-disabled:not-aria-busy:not-data-soft-disabled:hover';

	/**
	 * Three weights, plus one warning: `destructive` (the rose wash) is the committing button of
	 * every delete, inside the dialog that asks („Löschen“, „Papierkorb leeren“, „Konto löschen“).
	 * The trigger that opens that dialog stays quiet. One primary per view.
	 *
	 * A Button is flat (2026-12-07; until then the filled weights were keys, `shadow-key`): primary,
	 * secondary and destructive are a fill with the fine line (`shadow-line`), never lit from above
	 * and never over a drop. The line is what keeps the white secondary on a white card, and it
	 * takes ink 2 under `prefers-contrast: more`. Quiet is text.
	 */
	export const buttonVariants = tv({
		base: [
			'group/button relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-full',
			'transition-[scale,background-color,box-shadow,opacity] duration-(--dur-quick) ease-settle active:duration-(--dur-press)',
			'disabled:cursor-not-allowed disabled:opacity-45 aria-busy:cursor-progress',
			'data-soft-disabled:cursor-not-allowed data-soft-disabled:opacity-45',
			PRESS,
			/* Phosphor glyphs sit inside a padded box, so they are sized ~2px above the guide's 18/16/20. */
			"[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5"
		],
		variants: {
			variant: {
				/** The accent fill: the committing action („Erstellen“). The page's ink: light ink on the dark ground, dark ink on paper. */
				primary: `bg-accent text-accent-ink shadow-line ${HOVER}:bg-accent-hover`,
				/** The rose fill: deletes something. A pale red wash with a red word, careful without shouting. */
				destructive: `bg-danger-surface text-danger-ink shadow-line ${HOVER}:bg-danger-hover`,
				/** The plain fill: a touch lighter than the card in dark, white in light. */
				secondary: `bg-key text-cream-ink shadow-line ${HOVER}:bg-key-hover`,
				/** Text, flat: the least weight („Alle anzeigen“, „Abbrechen“ in a bar, „‹ Einstellungen“). A soft tint on hover. */
				quiet: `bg-transparent text-cream-ink ${HOVER}:bg-cream-strong`
			},
			size: {
				/*
				 * default is 44px, the icon button's height, so a text button and an icon button beside it
				 * are one row (48px with 24px sides until 2026-12-08: too much air around the label).
				 * Side padding follows the air above the label, not the height: about 1.6 times it (the
				 * golden ratio, rounded to the 2px grid), so a label sits in one even ring of air at every
				 * size. Line box in px at the touch density: 44 − 24 → 10 above → 16 at the sides;
				 * 36 − 20 → 8 → 14 (12.8, taken up to the Chip's and the Toggle's 14, so a small Button
				 * beside them is one geometry); 28 − 16 → 6 → 10.
				 */
				default: 'h-11 px-4 text-body font-semibold',
				/*
				 * Drawn 36px, the Chip's and the Toggle's height (40px until 2026-12-09: too close to the
				 * 44px default to read as a size of its own; the steps are 44, 36, 28). The ::before
				 * stretches the hit area to 44px without moving the layout.
				 */
				sm: "h-9 gap-1.5 px-3.5 text-tab before:absolute before:inset-x-0 before:-inset-y-1 [&_svg:not([class*='size-'])]:size-4.5",
				/* Inline in a row, 28px (Try again beside a failed write, a row's link); the ::before reaches 44px. */
				xs: "h-7 gap-1 px-2.5 text-label before:absolute before:inset-x-0 before:-inset-y-2 [&_svg:not([class*='size-'])]:size-4",
				/** Icon only, round, 44px (the mic, a header action). Give it an aria-label. */
				icon: "size-11 [&_svg:not([class*='size-'])]:size-5.5",
				/** Icon only in the chrome, 32px (a top bar's toggle, a row's „…“); the ::before reaches 44px. Give it an aria-label. */
				'icon-sm': "size-8 before:absolute before:-inset-1.5 [&_svg:not([class*='size-'])]:size-4"
			}
		},
		compoundVariants: [
			/* Quiet text needs less side padding than a filled shape, and no hover fill beyond its own pill. */
			{ variant: 'quiet', size: ['default', 'sm'], class: 'px-3' },
			{ variant: 'quiet', size: 'xs', class: 'px-2' },
			/* Quiet icon: a ghost circle in ink 2; the tint on hover. */
			{ variant: 'quiet', size: ['icon', 'icon-sm'], class: 'text-cream-ink-2' }
		],
		defaultVariants: { variant: 'secondary', size: 'default' }
	});

	export type ButtonVariant = VariantProps<typeof buttonVariants>['variant'];
	export type ButtonSize = VariantProps<typeof buttonVariants>['size'];
</script>

<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import { cn } from '#lib/utils.js';
	import { Spinner } from '#lib/registry/ui/spinner/index.js';

	/**
	 * Button: primary (the accent fill), secondary (the plain fill), destructive (the rose fill) or
	 * quiet (text), in sizes default (44px, the icon button's height), sm (36px, a 44px hit area), xs (28px, inline in a row:
	 * Try again, a row's link; a 44px hit area), icon (a 44px circle) and icon-sm (a 32px circle
	 * in the chrome; a 44px hit area). Always a pill, always flat: a fill and its fine line, no
	 * highlight and no drop. Pressing gives a little (scale 0.97).
	 *
	 * `loading` keeps the button's width: the label fades and shrinks out while a spinner fades in
	 * over it. A loading button stays focusable, reports `aria-busy`, and swallows clicks. Under
	 * reduced motion the spinner turns slowly (6s per turn). The spinner is Spinner's drawing.
	 *
	 * `focusableWhenDisabled` (with `disabled`): disabled, but it keeps focus, for a control at the
	 * end of a sequence (the last page, the first step) that a keyboard user steps onto: it reports
	 * `aria-disabled` instead of the native attribute, dims as a disabled button, answers neither
	 * hover nor press (`data-soft-disabled`), and swallows clicks. Without `disabled` it does
	 * nothing; while `loading` the busy look wins.
	 *
	 * @example
	 * <Button variant="primary">Erstellen</Button>
	 * <Button size="icon" variant="primary" aria-label="Sprechen"><Microphone aria-hidden="true" /></Button>
	 * <Button disabled={atEnd} focusableWhenDisabled>Weiter</Button>
	 */
	let {
		ref = $bindable(null),
		class: className,
		variant = 'secondary',
		size = 'default',
		loading = false,
		disabled,
		focusableWhenDisabled = false,
		type = 'button',
		onclick,
		children,
		...restProps
	}: HTMLButtonAttributes & {
		ref?: HTMLButtonElement | null;
		variant?: ButtonVariant;
		size?: ButtonSize;
		/** Busy: keeps the width, shows a spinner, ignores clicks, stays focusable. */
		loading?: boolean;
		/**
		 * With `disabled`: stays focusable (`aria-disabled`, not the native attribute), looks
		 * disabled and ignores clicks. Without `disabled` it does nothing.
		 */
		focusableWhenDisabled?: boolean;
	} = $props();

	// Disabled but focusable: no native `disabled`, so the attribute that styles it is ours.
	const softDisabled = $derived(!!disabled && focusableWhenDisabled);

	function handleClick(event: MouseEvent & { currentTarget: EventTarget & HTMLButtonElement }) {
		// Also stops a busy (or soft-disabled) submit button from submitting its form.
		if (loading || softDisabled) {
			event.preventDefault();
			return;
		}
		onclick?.(event);
	}
</script>

<button
	bind:this={ref}
	data-slot="button"
	data-variant={variant}
	data-size={size}
	{type}
	disabled={softDisabled ? undefined : disabled}
	aria-busy={loading || undefined}
	aria-disabled={loading || softDisabled || undefined}
	data-soft-disabled={(softDisabled && !loading) || undefined}
	class={cn(buttonVariants({ variant, size }), className)}
	onclick={handleClick}
	{...restProps}
>
	<span
		data-slot="button-label"
		class="inline-flex items-center justify-center gap-[inherit] transition-[opacity,scale] duration-(--dur-quick) ease-settle group-aria-busy/button:scale-95 group-aria-busy/button:opacity-0 motion-reduce:group-aria-busy/button:scale-100"
	>
		{@render children?.()}
	</span>
	<span
		data-slot="button-spinner"
		aria-hidden="true"
		class="pointer-events-none absolute inset-0 grid scale-75 place-items-center opacity-0 transition-[opacity,scale] duration-(--dur-quick) ease-settle group-aria-busy/button:scale-100 group-aria-busy/button:opacity-100 motion-reduce:scale-100"
	>
		<Spinner aria-hidden="true" class="size-4.5" />
	</span>
</button>

<style>
	/* Spinner turns on its own (800ms, 6s under reduced motion); in a Button only while busy. */
	button:not([aria-busy='true']) :global([data-slot='spinner']) {
		animation: none;
	}
</style>
