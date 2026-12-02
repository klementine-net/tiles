import {
	createHotkeys,
	detectPlatform,
	isHotkeySequence,
	parseHotkey,
	type CreateHotkeyDefinition,
	type RegisterableHotkey
} from '@tanstack/svelte-hotkeys';

/**
 * Keyboard shortcuts, on TanStack Hotkeys and in its syntax: single keys (`'?'`), sequences
 * (`['G', 'P']`: g, then p within a second) and modifier keys (`'Mod+K'`: ⌘ on a Mac, Ctrl
 * elsewhere; `Shift+`, `Alt+` too). What this app adds to it:
 *
 * - Every shortcut has a label: the `?` sheet lists it under its group (`ShortcutsList`).
 * - A plain key (no ⌘/Ctrl) is the screen's while the person types (a field, a cell), presses
 *   the focused button, or works in a tile's own screen (`data-editor-owner`: a canvas tool's
 *   letter, the editor's menus). A ⌘/Ctrl one reaches through (⌘K from a field).
 * - Nothing fires on a key something else already handled, a key held down, or one an input
 *   method is still composing.
 *
 * @example
 * // a page: registered for the component's lifetime
 * createShortcuts(() => [
 *   { keys: ['G', 'P'], label: m.go_profile(), group: m.navigation(), run: () => goto('/profile') },
 *   { keys: 'Mod+K', label: m.ask(), run: () => (open = true) }
 * ]);
 */
export type ShortcutDef = {
	/**
	 * The keys, in TanStack Hotkeys' syntax: `'?'`, `'Mod+K'`, `'Mod+Shift+PageUp'`, `'Escape'`,
	 * a sequence `['G', 'P']`.
	 */
	keys: RegisterableHotkey;
	/** What it does, as the sheet lists it. */
	label: string;
	/** The sheet's heading it sits under; the shell's „General“ when left out. */
	group?: string;
	/** Runs it (the event is already `preventDefault`ed). */
	run: (event: KeyboardEvent) => void;
	/** Left out of the sheet (a key that only lets go of something). */
	hidden?: boolean;
};

/** Whether this is a Mac (⌘ is `Mod`); false on the server. */
export const isMac = (): boolean => detectPlatform() === 'mac';

/** Whether shortcuts begin with ⌘/Ctrl: those reach through from a field or a tile's screen. */
function reachesThrough(keys: RegisterableHotkey): boolean {
	const first = isHotkeySequence(keys) ? keys[0] : keys;
	if (first === undefined) return false;
	const chord = parseHotkey(first, detectPlatform());
	return chord.ctrl || chord.meta;
}

/** Whether a tile's own screen or the editor's layers have the key: they own the plain keys. */
const ownedByScreen = (target: EventTarget | null) =>
	target instanceof Element && target.closest('[data-editor-owner]') !== null;

function toHotkey(def: ShortcutDef): CreateHotkeyDefinition {
	const through = reachesThrough(def.keys);
	return {
		hotkey: def.keys,
		callback: (event) => {
			if (event.repeat || event.isComposing) return;
			if (!through && ownedByScreen(event.target)) return;
			event.preventDefault();
			def.run(event);
		},
		options: {
			// A plain key is the focused control's: typed into a field, Space or Enter on a button.
			ignoreInputs: through ? 'auto' : true,
			// The sheet lists what has a name; a hidden one goes without.
			meta: def.hidden ? undefined : { name: def.label, group: def.group }
		}
	};
}

/**
 * Registers shortcuts for the calling component's lifetime (call during init). A function is
 * read reactively: when its result changes, the old ones are replaced.
 */
export function createShortcuts(defs: ShortcutDef[] | (() => ShortcutDef[])): void {
	createHotkeys(
		() => (typeof defs === 'function' ? defs() : defs).map(toHotkey),
		// Read in an effect, so in the browser only. On the window, the listener comes after every
		// other one (a dialog's own Escape); it leaves a handled key alone, and every key to the
		// listeners after it.
		() => ({
			target: window,
			ignoreDefaultPrevented: true,
			preventDefault: false,
			stopPropagation: false
		})
	);
}
