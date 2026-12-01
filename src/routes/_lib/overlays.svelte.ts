/**
 * The window's overlays that more than one place opens: ⌘K (the rail's Search key, the
 * shortcut, Home's key on a phone) and the shortcuts sheet (`?`, ⌘K's „Keyboard shortcuts“,
 * Settings). Only ever set in the browser; the server renders both closed.
 */
class Overlays {
	/** Quick find (quick-find.svelte). */
	find = $state(false);
	/** The keyboard shortcuts sheet (#lib/shell/shortcuts-sheet.svelte). */
	shortcuts = $state(false);
}

export const overlays = new Overlays();
