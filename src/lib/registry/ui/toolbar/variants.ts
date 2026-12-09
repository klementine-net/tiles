import { toggleVariants, type ToggleSize } from '#lib/registry/ui/toggle/index.js';
import { cn } from '#lib/utils.js';
import type { ToolbarGroupVariant } from './context.js';

/*
 * Every control in the bar has one geometry: the Toggle's quiet pill (a 36px pill or circle, 44px
 * to touch, bare until hovered), so a toggle, a button and a link line up as one row. The fine
 * density scales it by construction (spacing 4px → 3px: 27px drawn, 33px to touch).
 *
 * „On“ is the cream recess with full ink, not the Toggle's flat ink pill: a format bar often has
 * several toggles on at once (bold and italic and an alignment), and three dark pills in one white
 * bar shout. The recess reads as „pressed in“, the way a formatting key does, and keeps the bar
 * calm. Hovering an off item shows a lighter wash of the same recess, so hover never looks like on.
 * The overrides repeat the Toggle's modifier order exactly, so the class merge replaces them.
 */
const ON = [
	'data-[state=on]:bg-cream-strong data-[state=on]:text-cream-ink enabled:data-[state=on]:hover:text-cream-ink',
	'enabled:data-[state=on]:hover:bg-cream-strong',
	'enabled:data-[state=off]:hover:bg-cream-strong/60'
];

/*
 * The segmented group (one of a few, type="single"): the Tabs' look at the bar's scale. The group
 * is the cream recess, a capsule 36px across (2px around 32px segments), so it sits in the bar
 * without growing it; the picked segment is flat as a Button is (bg-key and the fine line, shadow-line), the
 * others bare ink 2 that deepens to full ink on hover (no wash: the recess is already that colour).
 * The ::before still stretches each segment to 44px to touch. In a disabled group the track fades
 * once, as a whole, so the segments do not fade a second time.
 */
const SEGMENT = [
	'data-[state=on]:bg-key data-[state=on]:text-cream-ink enabled:data-[state=on]:hover:text-cream-ink',
	'data-[state=on]:shadow-line enabled:data-[state=off]:hover:bg-transparent',
	'[[data-disabled]>&]:disabled:opacity-100'
];
const SEGMENT_SIZE: Record<ToggleSize & string, string> = {
	default: 'h-8 px-3 before:-inset-y-1.5',
	icon: 'size-8 before:-inset-1.5'
};

/** The track of a segmented ToolbarGroup (see SEGMENT). */
export const toolbarSegmentedGroupClass = 'rounded-full bg-cream-sunk p-0.5 data-disabled:opacity-45';

// A toggle of a ToolbarGroup.
export function toolbarItemClass(size: ToggleSize, variant: ToolbarGroupVariant = 'default') {
	if (variant === 'segmented')
		return cn(toggleVariants({ variant: 'quiet', size }), SEGMENT, SEGMENT_SIZE[size ?? 'default']);
	return cn(toggleVariants({ variant: 'quiet', size }), ON);
}

/*
 * A button: the same pill without a state, so its hover is written out (the Toggle's is gated on
 * data-state=off). A text button speaks in full ink (it names an action); a glyph rests in ink 2
 * as the toggles do.
 */
export function toolbarButtonClass(size: ToggleSize) {
	return cn(
		toggleVariants({ variant: 'quiet', size }),
		'enabled:hover:bg-cream-strong/60 enabled:active:bg-cream-strong',
		size === 'default' && 'text-cream-ink'
	);
}

/*
 * A link: an anchor matches neither :enabled nor :disabled, so hover and press are written without
 * them, and „disabled“ is aria-disabled (bits leaves the link focusable in the roving order).
 */
export function toolbarLinkClass(size: ToggleSize) {
	return cn(
		toggleVariants({ variant: 'quiet', size }),
		'hover:bg-cream-strong/60 hover:text-cream-ink active:bg-cream-strong motion-safe:active:scale-[0.97]',
		'aria-disabled:pointer-events-none aria-disabled:opacity-45',
		size === 'default' && 'text-cream-ink'
	);
}
