import {
	detectPlatform,
	formatForDisplay,
	formatHotkey,
	isHotkeySequence,
	LINUX_MODIFIER_LABELS,
	MAC_MODIFIER_SYMBOLS,
	parseHotkey,
	WINDOWS_MODIFIER_LABELS,
	type HotkeyPlatform,
	type RegisterableHotkey
} from '@tanstack/hotkeys';
import { m } from '#lib/paraglide/messages.js';

/** The words for the keys that have a name, in the reader's language (Paraglide's `m.key_*`). */
export type KeyWords = {
	key_mod: string;
	key_mod_mac: string;
	key_shift: string;
	key_alt: string;
	key_enter: string;
	key_escape: string;
	key_space: string;
	key_backspace: string;
};

/** The named keys' words, in the reader's language. */
export const keyWords = (): KeyWords => ({
	key_mod: m.key_mod(),
	key_mod_mac: m.key_mod_mac(),
	key_shift: m.key_shift(),
	key_alt: m.key_alt(),
	key_enter: m.key_enter(),
	key_escape: m.key_escape(),
	key_space: m.key_space(),
	key_backspace: m.key_backspace()
});

const MODIFIER_LABELS = {
	mac: MAC_MODIFIER_SYMBOLS,
	windows: WINDOWS_MODIFIER_LABELS,
	linux: LINUX_MODIFIER_LABELS
} as const;

/**
 * A shortcut as key caps, one list per step (`'Mod+K'` → [['⌘', 'K']] on a Mac, [['Ctrl', 'K']]
 * elsewhere; `['G', 'P']` → [['G'], ['P']]), for anything that shows a shortcut beside what it
 * does: the sheet, ⌘K's actions, a tooltip. TanStack Hotkeys draws the caps in the platform's
 * order; the keys with a name take this app's words for them.
 */
export function keyCaps(
	keys: RegisterableHotkey,
	platform: HotkeyPlatform = detectPlatform(),
	words: KeyWords = keyWords()
): string[][] {
	const labels = MODIFIER_LABELS[platform];
	// A Mac's modifiers are symbols and stay so; elsewhere they are words.
	const modifiers = new Map(
		platform === 'mac'
			? [[labels.Meta, words.key_mod_mac]]
			: [
					[labels.Control, words.key_mod],
					[labels.Shift, words.key_shift],
					[labels.Alt, words.key_alt]
				]
	);
	const keyLabels = {
		Enter: words.key_enter,
		Escape: words.key_escape,
		Space: words.key_space,
		Backspace: words.key_backspace,
		Tab: 'Tab',
		Delete: 'Del',
		PageUp: 'PgUp',
		PageDown: 'PgDn'
	};
	const steps = isHotkeySequence(keys) ? keys : [keys];
	return steps.map((step) =>
		formatForDisplay(step, { platform, parts: true, keyLabels }).map(
			(cap) => modifiers.get(cap) ?? cap
		)
	);
}

/**
 * A shortcut as `aria-keyshortcuts` says it (`'Mod+K'` → `Control+K`, `Meta+K` on a Mac). ARIA
 * has no way to say a sequence (g, then h), so a sequence has none.
 */
export function ariaKeys(
	keys: RegisterableHotkey,
	platform: HotkeyPlatform = detectPlatform()
): string | undefined {
	if (!isHotkeySequence(keys)) return formatHotkey(parseHotkey(keys, platform));
	return keys.length === 1 ? ariaKeys(keys[0], platform) : undefined;
}
