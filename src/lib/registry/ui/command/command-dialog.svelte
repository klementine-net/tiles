<script lang="ts">
	import { Dialog as DialogPrimitive, type Command as CommandPrimitive } from 'bits-ui';
	import type { ComponentProps, Snippet } from 'svelte';
	import { watchClose } from '#lib/registry/ui/close-watcher/index.js';
	import { inertOutside, pressOnKept, releaseInert } from '#lib/registry/ui/inert-outside/index.js';
	import { dialogVariants } from '#lib/registry/ui/dialog/index.js';
	import { cn } from '#lib/utils.js';
	import Command from './command.svelte';

	/**
	 * CommandDialog: Quick Find, a Command in a dialog (bits-ui Dialog: focus trap, Escape and the
	 * veil close it, focus returns). The Dialog's veil and surface, 560px wide, standing 12% under
	 * the top of the screen rather than centred, so the field stays put while the results below it
	 * grow and shrink. Focus lands in the field.
	 *
	 * Motion: none to speak of. It is opened from the keyboard many times a day, so it appears with
	 * a press-length fade (80ms) and no travel, and leaves the same way.
	 *
	 * `aria-label` is required: it names the dialog and the search („Schnellsuche“). Children are
	 * the CommandInput and CommandList; other props go to the Command. Opening it from a shortcut
	 * (⌘K, „/“) is the caller's: listen on the window and set `open`.
	 *
	 * Back (Android's button or gesture, where the browser has `CloseWatcher`) closes it like
	 * Escape, instead of leaving the page. While it is open the page behind is `inert`
	 * (inertOutside), except the Toaster.
	 *
	 * Focus: on close it returns to what had it when the dialog opened (the button pressed, or
	 * the control that had focus when the shortcut was pressed). It has no trigger of its own, so
	 * when nothing had focus (opened on load, or by a shortcut while focus was on `<body>`) pass
	 * `onCloseAutoFocus` and focus your opening control there (`event.preventDefault()` first),
	 * otherwise focus would stay on `<body>`.
	 *
	 * @example
	 * <CommandDialog bind:open aria-label="Schnellsuche">
	 *   <CommandInput placeholder="Suchen …" />
	 *   <CommandList>…</CommandList>
	 * </CommandDialog>
	 */
	let {
		open = $bindable(false),
		value = $bindable(''),
		ref = $bindable(null),
		'aria-label': ariaLabel,
		onOpenChange,
		onCloseAutoFocus,
		portalProps,
		class: className,
		children,
		...restProps
	}: Omit<CommandPrimitive.RootProps, 'label' | 'aria-label' | 'children'> & {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		/**
		 * Called as the dialog hands focus back on close (bits-ui Dialog's). Prevent the default and
		 * focus your own control, e.g. the „Suchen“ button, when the dialog may have been opened
		 * while nothing had focus.
		 */
		onCloseAutoFocus?: (event: Event) => void;
		/** Names the dialog and its search, e.g. „Schnellsuche“. */
		'aria-label': string;
		/** Where the dialog and its veil render (bits-ui Portal: `to`, `disabled`). */
		portalProps?: Omit<ComponentProps<typeof DialogPrimitive.Portal>, 'children'>;
		children?: Snippet;
	} = $props();

	// Back closes it (a no-op where CloseWatcher is missing).
	$effect(() => {
		if (!open) return;
		return watchClose(() => {
			if (!open) return;
			open = false;
			onOpenChange?.(false);
		});
	});

	// The page behind is inert while it is open (the Toaster stays usable).
	let surface = $state<HTMLElement | null>(null);
	$effect(() => {
		if (surface) return inertOutside()(surface);
	});

	// Give the page back first (an inert control refuses focus), then the caller's say.
	function handleCloseAutoFocus(event: Event) {
		releaseInert(surface);
		onCloseAutoFocus?.(event);
	}

	const variants = dialogVariants();
	// Instant in, instant out: a press-length fade, no travel (see above).
	const QUICK = 'duration-(--dur-press) data-ending-style:duration-(--dur-press)';
</script>

<DialogPrimitive.Root bind:open {onOpenChange}>
	<DialogPrimitive.Portal {...portalProps}>
		<DialogPrimitive.Overlay data-slot="command-dialog-overlay" class={cn(variants.overlay(), QUICK)} />
		<DialogPrimitive.Content
			bind:ref={surface}
			data-slot="command-dialog"
			onInteractOutside={(event) => pressOnKept(event) && event.preventDefault()}
			onCloseAutoFocus={handleCloseAutoFocus}
			aria-label={ariaLabel}
			aria-describedby={undefined}
			class={cn(
				variants.content(),
				QUICK,
				'motion-safe:data-starting-style:translate-y-0 motion-safe:data-ending-style:translate-y-0',
				'mt-[12vh] max-h-[calc(100%-12vh-calc(var(--spacing)*8))] max-w-[calc(var(--spacing)*140)] gap-0 overflow-hidden rounded-lg p-0'
			)}
		>
			<Command
				bind:ref
				bind:value
				label={ariaLabel}
				class={cn('min-h-0 rounded-none bg-transparent', className)}
				{...restProps}
			>
				{@render children?.()}
			</Command>
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>
