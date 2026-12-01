<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import { watchClose } from '#lib/registry/ui/close-watcher/index.js';

	/**
	 * Dialog: a centred dialog over the veil (bits-ui Dialog: focus trap, Escape and a press on the
	 * veil close it, focus returns to whatever opened it). Holds `open`; renders nothing itself.
	 * It is the Drawer's surface, centred: use it for a short task that needs the
	 * whole attention on a desktop (rename a list, a form of two fields). On a phone, or for a list
	 * of actions, prefer the Drawer. To confirm something that cannot be undone, AlertDialog.
	 *
	 * Back: where the browser has `CloseWatcher` (Chrome, Android), the back button or gesture
	 * closes the open dialog like Escape (`onOpenChange(false)`), instead of leaving the page.
	 * Opened without a gesture (on load, from a timer), it closes together with the layer opened
	 * before it on one back (see `watchClose`).
	 *
	 * @example
	 * <Dialog bind:open>
	 *   <DialogTrigger>{#snippet child({ props })}<Button {...props}>Umbenennen</Button>{/snippet}</DialogTrigger>
	 *   <DialogContent>
	 *     <DialogHeader><DialogTitle>Liste umbenennen</DialogTitle></DialogHeader>
	 *     …
	 *   </DialogContent>
	 * </Dialog>
	 */
	let {
		open = $bindable(false),
		onOpenChange,
		children,
		...restProps
	}: DialogPrimitive.RootProps = $props();

	// Back closes it (one watcher per open dialog; a no-op where CloseWatcher is missing).
	$effect(() => {
		if (!open) return;
		return watchClose(() => {
			if (!open) return;
			open = false;
			onOpenChange?.(false);
		});
	});
</script>

<DialogPrimitive.Root bind:open {onOpenChange} {children} {...restProps} />
