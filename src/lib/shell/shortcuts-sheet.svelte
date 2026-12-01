<script lang="ts">
	import {
		Dialog,
		DialogCloseButton,
		DialogContent,
		DialogHeader,
		DialogTitle
	} from '#lib/registry/ui/dialog/index.js';
	import { cn } from '#lib/utils.js';
	import { m } from '#lib/paraglide/messages.js';
	import ShortcutsList from './shortcuts-list.svelte';
	import { useShortcuts } from './shortcuts.svelte.js';

	/**
	 * The „Keyboard shortcuts“ sheet: everything the app registered (`createShortcuts`), grouped
	 * under its headings, each with its key caps. `?` opens it (the sheet registers that itself and
	 * lists it); Escape, the ×, or a press outside closes it. Mount it once, in the window, after
	 * `provideShortcuts()`.
	 */
	let {
		open = $bindable(false),
		class: className
	}: {
		/** Whether it is open (bindable: a menu item can open it too). */
		open?: boolean;
		/** Classes for the dialog's content. */
		class?: string;
	} = $props();

	const registry = useShortcuts();
	// Its own key, listed like any other.
	$effect(() =>
		registry.add([{ keys: '?', label: m.shortcuts_open(), run: () => (open = !open) }])
	);
</script>

<Dialog bind:open>
	<DialogContent class={cn('max-h-[85vh] overflow-y-auto', className)}>
		<DialogCloseButton aria-label={m.shortcuts_close()} />
		<DialogHeader>
			<DialogTitle>{m.shortcuts_title()}</DialogTitle>
		</DialogHeader>
		<ShortcutsList id="shortcuts-sheet" />
	</DialogContent>
</Dialog>
