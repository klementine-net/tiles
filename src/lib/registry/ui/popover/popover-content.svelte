<script lang="ts" module>
	/*
	 * The floating surface, one owner for every floating panel (Popover, DropdownMenu, ContextMenu,
	 * Menubar, NavigationMenu, HoverCard, Select): it lies on top, so it is one of the few things
	 * with a shadow (shadow-float: the strong fine line plus two soft layers, stronger in dark),
	 * radius lg 16, on the layer surface (bg-layer: one step lighter than the cards in dark, white
	 * in light). The line keeps it apart from a card it opens over, in light and dark. Inside it
	 * --surface and --cream-strong re-base on the layer, so a card or a highlighted row inside reads
	 * against the layer, not against the page's card.
	 *
	 * Motion: it grows out of its trigger (from 97%, origin at the trigger, which bits-ui hands over
	 * as a CSS variable) while it fades in, quick 140ms on settle; it leaves faster than it came, a
	 * fade in press 80ms on the exit curve. Reduced motion: the fade only.
	 */
	export const floatingSurface = [
		'z-50 rounded-lg bg-layer text-cream-ink shadow-float outline-none',
		/* inside, the neutral steps re-base on the layer: a card is the layer, the tint one step above it */
		'[--surface:var(--layer-surface)] [--cream-strong:var(--layer-strong)]',
		'transition-[opacity,scale] duration-(--dur-quick) ease-settle',
		'data-starting-style:opacity-0 motion-safe:data-starting-style:scale-[0.97]',
		'data-ending-style:opacity-0 data-ending-style:duration-(--dur-press) data-ending-style:ease-exit'
	];
</script>

<script lang="ts">
	import { Popover as PopoverPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { cn } from '#lib/utils.js';
	import { focusFirst, nextTabStop, returnFocus, tabStops, triggerOf } from '#lib/registry/ui/focus-return/index.js';
	import { findPopover } from './context.js';

	/**
	 * PopoverContent: the popover, the floating surface (the card on the float shadow), radius lg 16 with 16px padding
	 * (so a 4px-radius thing flush inside is concentric; controls keep their own radii), 288px wide
	 * by default (`class="w-80"` for more), 6px from its trigger, below it by default. `size="sm"`
	 * is the compact one (12px padding, 256px, radius md 14, the title in tab type).
	 *
	 * It commits as you go: a setting inside takes effect when it changes, and the popover is
	 * dismissed by a press outside or Escape, so it needs no „Fertig“ (a form inside keeps its
	 * submit button).
	 *
	 * Motion: it grows out of the trigger (from 97%, origin at the trigger) while it fades in, quick
	 * 140ms on settle, and leaves as a press-length fade. Reduced motion: the fade only.
	 *
	 * Keyboard: focus moves in when it opens (onto the first control, or onto the panel itself when
	 * it holds only words; the panel then shows the ring). It is not modal, so Tab does not cycle
	 * inside: Tab past its last control closes it and goes on to what follows the trigger, as if
	 * the panel sat right after it; Shift+Tab before its first control closes it and goes back to
	 * the trigger. Escape (or a close button inside) closes it and focus returns to the trigger
	 * (also when it was opened by code while nothing had focus). A
	 * press outside closes it too: on something that takes focus (a button, a field) focus stays
	 * where the user pressed, as anywhere on the page; on the bare page it returns to the trigger.
	 * `trapFocus` brings bits-ui's trap back (Tab cycles inside) for a popover that must be
	 * finished before moving on.
	 *
	 * Words come from the caller: give it a PopoverTitle and point `aria-labelledby` at it (or an
	 * `aria-label`).
	 *
	 * It renders in a portal on `<body>`. Inside a subtree that forces a theme or a density, pass
	 * `portalProps={{ disabled: true }}` so it keeps that subtree's tokens.
	 *
	 * @example
	 * <PopoverContent aria-labelledby="erinnern-titel">
	 *   <PopoverHeader><PopoverTitle id="erinnern-titel">Erinnern</PopoverTitle></PopoverHeader>
	 *   …
	 * </PopoverContent>
	 */
	let {
		ref = $bindable(null),
		class: className,
		sideOffset = 6,
		align = 'start',
		trapFocus = false,
		size = 'default',
		portalProps,
		onkeydown,
		onCloseAutoFocus,
		children,
		...restProps
	}: PopoverPrimitive.ContentProps & {
		/**
		 * `default`: 16px padding, 288px wide, the title in body type. `sm`: a compact popover for a
		 * quick setting or a one-field form: 12px padding and gaps, 256px wide, radius md 14, the
		 * title in tab type (put small controls inside: Button `sm`, a 36px field).
		 */
		size?: 'default' | 'sm';
		/** Where the popover renders (bits-ui Portal: `to`, `disabled`). */
		portalProps?: Omit<ComponentProps<typeof PopoverPrimitive.Portal>, 'children'>;
	} = $props();

	const popover = findPopover();

	// Not trapped: Tab at either end leaves, as if the panel sat right after its trigger in the page
	// (in a portal it sits at the end of <body>, where the browser would send Tab out of the page).
	function handleKeydown(event: KeyboardEvent & { currentTarget: EventTarget & HTMLDivElement }) {
		onkeydown?.(event);
		if (event.defaultPrevented || trapFocus || event.key !== 'Tab' || !ref) return;
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const stops = tabStops(ref);
		const active = document.activeElement;
		const onPanel = active === ref;
		if (!onPanel && active !== (event.shiftKey ? stops[0] : stops.at(-1))) return;
		if (onPanel && !event.shiftKey && stops.length) return;
		const trigger = triggerOf(ref);
		const target = event.shiftKey ? trigger : trigger && nextTabStop(trigger, 1, ref);
		if (target) {
			event.preventDefault();
			focusFirst(target);
		}
		popover?.close();
	}
	// bits-ui returns focus to the trigger when the panel goes. Ask where focus already is: on
	// something outside the panel (Tab moved it on, the user pressed a control elsewhere), it stays
	// there; still in the panel or on <body> (Escape, a close button inside, a press on the bare
	// page), it goes back to the trigger.
	// The panel and its trigger, kept while it is open: bits-ui asks as the panel unmounts, when
	// `ref` may already be gone.
	let panel: HTMLElement | null = null;
	let trigger: HTMLElement | null = null;
	$effect(() => {
		const node = ref;
		if (!node) return;
		panel = node;
		// bits-ui points the trigger at the panel a moment after the panel mounts.
		const frame = requestAnimationFrame(() => (trigger = triggerOf(node)));
		return () => cancelAnimationFrame(frame);
	});
	function handleCloseAutoFocus(event: Event) {
		onCloseAutoFocus?.(event);
		const layer = ref ?? panel;
		const active = document.activeElement;
		if (active && active !== document.body && !layer?.contains(active)) {
			event.preventDefault();
			return;
		}
		// Opened by code while nothing had focus, bits-ui has nothing to return to: the trigger.
		if (!event.defaultPrevented) returnFocus(layer, () => trigger ?? triggerOf(layer));
	}
</script>

<PopoverPrimitive.Portal {...portalProps}>
	<PopoverPrimitive.Content
		bind:ref
		data-slot="popover-content"
		data-size={size}
		{sideOffset}
		{align}
		class={cn(
			floatingSurface,
			'group/popover-content flex w-72 max-w-[calc(100vw-calc(var(--spacing)*8))] flex-col gap-4 p-card-pad',
			size === 'sm' && 'w-64 gap-3 rounded-md p-3',
			'origin-(--bits-popover-content-transform-origin)',
			/* focus on the panel itself (a popover of words): the system ring */
			'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
			className
		)}
		{trapFocus}
		onkeydown={handleKeydown}
		onCloseAutoFocus={handleCloseAutoFocus}
		{...restProps}
	>
		{@render children?.()}
	</PopoverPrimitive.Content>
</PopoverPrimitive.Portal>
