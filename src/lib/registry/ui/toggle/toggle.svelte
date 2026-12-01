<script lang="ts" module>
	import type { VariantProps } from 'tailwind-variants';
	import { tv } from '#lib/utils.js';

	/*
	 * A toggle is usually one of a set (a ToggleGroup, a toolbar), so it is flat: off is recessed or
	 * bare, on is the accent's wash with its ink (a tint, never a key). Pressing dips it to 97%, in
	 * 80ms, out on quick 140ms. Tailwind v4's scale writes the individual property, so the
	 * transition names it.
	 *
	 * The fill eases over quick on settle; the label switches its ink a moment into the turn (10% on,
	 * 17% off), when the fill is far enough over to carry it. Scaled by --dur-quick, so the Zeitlupe
	 * slows it with everything else. The last entry of each list below is `color`. Without a state
	 * (a ToolbarButton borrows this look) everything fades on quick.
	 */
	const TIMING = [
		'transition-[translate,scale,box-shadow,background-color,color] ease-settle',
		'[transition-duration:var(--dur-quick)] active:[transition-duration:var(--dur-press)]',
		'data-[state]:[transition-duration:var(--dur-quick),var(--dur-quick),var(--dur-quick),var(--dur-quick),0s]',
		'data-[state]:active:[transition-duration:var(--dur-press),var(--dur-press),var(--dur-press),var(--dur-press),0s]',
		'data-[state=on]:[transition-delay:0s,0s,0s,0s,calc(var(--dur-quick)*0.1)]',
		'data-[state=off]:[transition-delay:0s,0s,0s,0s,calc(var(--dur-quick)*0.17)]'
	];

	const KEY = [
		'data-[state=on]:bg-sky-strong data-[state=on]:text-sky-ink enabled:data-[state=on]:hover:text-sky-ink',
		'motion-safe:enabled:active:scale-[0.97]'
	];

	/**
	 * Shared by Toggle and ToggleGroupItem (one look for „on“ across the system).
	 *   variant sunk     (default) off sits in the flat recess (cream-recess, never the deep
	 *                    well), ink 2: a set of options on a card or the page;
	 *   variant quiet    off is bare ink 2 with a tint on hover: a toolbar, where the off state
	 *                    should not draw the eye.
	 *   size default     a 36px pill in tab type (a chip); 44px to touch.
	 *   size icon        a 36px circle for one glyph; 44px to touch. Give it an aria-label.
	 *   surface default  the page or a card: on is the accent's wash (sky strong, sky ink).
	 *   surface charcoal inside a charcoal block. Off, sunk: a wash of the charcoal ink in its full
	 *                    ink, as Chip's and Kbd's (the charcoal recess vanishes on the dark inset,
	 *                    and ink 2 on the wash is under 4.5:1); quiet: bare, ink 2, the charcoal
	 *                    recess on hover. On: the inverse pill
	 *                    (the charcoal ink, the block's colour as text), the ring in the accent.
	 */
	export const toggleVariants = tv({
		base: [
			'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full whitespace-nowrap select-none',
			'text-tab text-cream-ink-2 tabular-nums',
			...TIMING,
			"before:absolute before:-inset-1 before:content-['']",
			"[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5",
			'enabled:hover:text-cream-ink',
			'disabled:cursor-not-allowed disabled:opacity-45',
			...KEY
		],
		variants: {
			variant: {
				sunk: '',
				quiet: ''
			},
			size: {
				default: 'h-9 px-3.5 before:inset-x-0',
				icon: 'size-9'
			},
			surface: {
				default: '',
				charcoal: [
					'[--focus-ring:var(--charcoal-accent)] text-charcoal-ink-2 enabled:hover:text-charcoal-ink',
					'data-[state=on]:bg-charcoal-ink data-[state=on]:text-charcoal-surface enabled:data-[state=on]:hover:text-charcoal-surface'
				]
			}
		},
		compoundVariants: [
			{ variant: 'sunk', surface: 'default', class: 'bg-cream-recess enabled:data-[state=off]:hover:bg-cream-strong' },
			{ variant: 'quiet', surface: 'default', class: 'bg-transparent enabled:data-[state=off]:hover:bg-cream-strong' },
			{ variant: 'sunk', surface: 'charcoal', class: 'bg-charcoal-ink/12 text-charcoal-ink enabled:data-[state=off]:hover:bg-charcoal-ink/18' },
			{ variant: 'quiet', surface: 'charcoal', class: 'bg-transparent enabled:data-[state=off]:hover:bg-charcoal-sunk' }
		],
		defaultVariants: { variant: 'sunk', size: 'default', surface: 'default' }
	});

	export type ToggleVariant = VariantProps<typeof toggleVariants>['variant'];
	export type ToggleSize = VariantProps<typeof toggleVariants>['size'];
	export type ToggleSurface = VariantProps<typeof toggleVariants>['surface'];
</script>

<script lang="ts">
	import { Toggle as TogglePrimitive } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	/**
	 * Toggle: one thing that is on or off and acts at once, shown as a pressable pill (bits-ui
	 * Toggle, `aria-pressed`). Off it rests in the recess (`sunk`) or bare (`quiet`); on, it takes
	 * the accent's wash. Flat in every state. For a setting with a name and a sentence use a Switch in a Field row;
	 * for a set of these, a ToggleGroup.
	 *
	 * Sizes `default` (36px pill, tab type) and `icon` (36px circle; give it an `aria-label`),
	 * both 44px to touch. `surface="charcoal"` re-tints both looks for a charcoal block (on is the
	 * inverse pill, the focus ring the block's accent).
	 *
	 * @example
	 * <Toggle bind:pressed={nurHeute}>Nur heute</Toggle>
	 * <Toggle size="icon" variant="quiet" aria-label="Angeheftet"><PushPin /></Toggle>
	 */
	let {
		ref = $bindable(null),
		pressed = $bindable(false),
		class: className,
		variant = 'sunk',
		size = 'default',
		surface = 'default',
		...restProps
	}: TogglePrimitive.RootProps & {
		variant?: ToggleVariant;
		size?: ToggleSize;
		/** The block it sits on: `default` (the ground, a card) or `charcoal`. */
		surface?: ToggleSurface;
	} = $props();
</script>

<TogglePrimitive.Root
	bind:ref
	bind:pressed
	data-slot="toggle"
	data-variant={variant}
	data-size={size}
	data-surface={surface}
	class={cn(toggleVariants({ variant, size, surface }), className)}
	{...restProps}
/>
