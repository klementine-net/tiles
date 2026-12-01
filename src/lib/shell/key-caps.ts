import { m } from '#lib/paraglide/messages.js';
import { formatSteps, parseKeys, type KeyStep, type KeyWords } from './shortcuts.svelte.js';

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

/**
 * A shortcut as key caps, one list per step (`mod+k` → [['⌘', 'K']]), for anything that shows
 * a shortcut beside what it does: the sheet, ⌘K's actions, a tooltip.
 */
export const keyCaps = (keys: string | KeyStep[]): string[][] =>
	formatSteps(typeof keys === 'string' ? parseKeys(keys) : keys, keyWords());
