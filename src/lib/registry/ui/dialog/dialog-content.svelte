<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import type { ComponentProps } from 'svelte';
	import { cn } from '#lib/utils.js';
	import { inertOutside, pressOnKept, releaseInert } from '#lib/registry/ui/inert-outside/index.js';
	import { returnFocus, triggerOf } from '#lib/registry/ui/focus-return/index.js';
	import DialogOverlay from './dialog-overlay.svelte';
	import { dialogVariants } from './dialog-variants.js';

	/**
	 * DialogContent: the dialog itself, with its veil, in a portal. The Drawer's surface as a centred
	 * dialog at every width: the surface on the float shadow, all corners xl 28, 24px padding, at most
	 * 440px wide (`--narrow-column`) and 16px clear of the screen's edges; it scrolls inside when it
	 * is taller than the screen. A size container (`@container/dialog`): the footer stacks its
	 * buttons until the dialog is 352px wide.
	 *
	 * Motion: it rises 16px while it fades in, calm 320ms on settle, and sinks back while it fades
	 * out, base 220ms; the veil fades with it. Reduced motion: the fade only. Centred dialogs keep a
	 * centre origin: they belong to the screen, not to the trigger.
	 *
	 * Keyboard: focus is trapped inside and lands on the first control; Escape closes and focus
	 * returns to what had it when the dialog opened. Opened by code while nothing had focus (on
	 * load, from a timer), focus returns to its DialogTrigger when there is one, never to
	 * `<body>`. A caller's `onCloseAutoFocus` that prevents the default takes over. While it is open the page behind is `inert` (inertOutside), except
	 * the Toaster: a toast raised meanwhile stays above the veil, and pressing it does not close
	 * the dialog.
	 *
	 * Words come from the caller: give it a DialogTitle (or an `aria-label`), and a
	 * DialogDescription or `aria-describedby={undefined}` when there is nothing to describe.
	 *
	 * It renders in a portal on `<body>`. Inside a subtree that forces a theme or a density, pass
	 * `portalProps={{ disabled: true }}` so it keeps that subtree's tokens.
	 *
	 * @example
	 * <DialogContent>
	 *   <DialogCloseButton aria-label="Schließen" />
	 *   <DialogHeader>
	 *     <DialogTitle>Liste umbenennen</DialogTitle>
	 *     <DialogDescription>Der neue Name gilt auf allen Geräten.</DialogDescription>
	 *   </DialogHeader>
	 *   <Input aria-label="Name" value="Einkauf" />
	 *   <DialogFooter>
	 *     <DialogClose>{#snippet child({ props })}<Button {...props}>Abbrechen</Button>{/snippet}</DialogClose>
	 *     <Button variant="primary">Speichern</Button>
	 *   </DialogFooter>
	 * </DialogContent>
	 */
	let {
		ref = $bindable(null),
		class: className,
		portalProps,
		onInteractOutside,
		onCloseAutoFocus,
		children,
		...restProps
	}: DialogPrimitive.ContentProps & {
		/** Where the dialog and its veil render (bits-ui Portal: `to`, `disabled`). */
		portalProps?: Omit<ComponentProps<typeof DialogPrimitive.Portal>, 'children'>;
	} = $props();

	// The page behind is inert while it is open (the Toaster stays usable).
	$effect(() => {
		if (ref) return inertOutside()(ref);
	});
	// Focus goes back to the trigger before the state says closed: give the page back first.
	// Opened by code, bits-ui has nothing to return to: then the trigger.
	function handleCloseAutoFocus(event: Event) {
		releaseInert(ref);
		onCloseAutoFocus?.(event);
		if (!event.defaultPrevented) returnFocus(ref, triggerOf(ref));
	}
	function handleInteractOutside(event: PointerEvent) {
		onInteractOutside?.(event);
		if (pressOnKept(event)) event.preventDefault();
	}
</script>

<DialogPrimitive.Portal {...portalProps}>
	<DialogOverlay />
	<DialogPrimitive.Content
		bind:ref
		data-slot="dialog-content"
		class={cn(dialogVariants().content(), className)}
		onInteractOutside={handleInteractOutside}
		onCloseAutoFocus={handleCloseAutoFocus}
		{...restProps}
	>
		{@render children?.()}
	</DialogPrimitive.Content>
</DialogPrimitive.Portal>
