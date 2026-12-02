import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ariaKeys, keyCaps, type KeyWords } from '../src/lib/shell/key-caps.ts';
import en from '../messages/en.json' with { type: 'json' };
import de from '../messages/de.json' with { type: 'json' };

/*
 * A shortcut as key caps: TanStack Hotkeys draws them in the platform's order, and the keys
 * with a name take this app's words for them, in both languages. Every shortcut the app
 * registers is shown here once.
 */

const words = (messages: Record<string, string>): KeyWords => ({
	key_mod: messages.key_mod,
	key_mod_mac: messages.key_mod_mac,
	key_shift: messages.key_shift,
	key_alt: messages.key_alt,
	key_enter: messages.key_enter,
	key_escape: messages.key_escape,
	key_space: messages.key_space,
	key_backspace: messages.key_backspace
});

test('a Mac shows its symbols, in the order the Mac shows them', () => {
	const mac = (keys: Parameters<typeof keyCaps>[0]) => keyCaps(keys, 'mac', words(en));
	assert.deepEqual(mac('Mod+K'), [['⌘', 'K']]);
	assert.deepEqual(mac('Mod+\\'), [['⌘', '\\']]);
	assert.deepEqual(mac('Mod+Shift+]'), [['⇧', '⌘', ']']]);
	assert.deepEqual(mac('Mod+Alt+M'), [['⌥', '⌘', 'M']]);
	assert.deepEqual(mac('Mod+Shift+PageUp'), [['⇧', '⌘', 'PgUp']]);
});

test('elsewhere the modifiers are words, in the reader’s language', () => {
	assert.deepEqual(keyCaps('Mod+K', 'linux', words(en)), [['Ctrl', 'K']]);
	assert.deepEqual(keyCaps('Mod+K', 'linux', words(de)), [['Strg', 'K']]);
	assert.deepEqual(keyCaps('Mod+Shift+Tab', 'windows', words(en)), [['Ctrl', 'Shift', 'Tab']]);
	assert.deepEqual(keyCaps('Mod+Shift+Tab', 'windows', words(de)), [['Strg', 'Umschalt', 'Tab']]);
	assert.deepEqual(keyCaps('Mod+Alt+M', 'linux', words(de)), [['Strg', 'Alt', 'M']]);
	assert.deepEqual(keyCaps('Mod+Shift+PageDown', 'linux', words(en)), [['Ctrl', 'Shift', 'PgDn']]);
});

test('keys with a name say it; a sequence is a list per step', () => {
	assert.deepEqual(keyCaps('Escape', 'linux', words(en)), [['Esc']]);
	assert.deepEqual(keyCaps('Enter', 'linux', words(de)), [['Eingabe']]);
	assert.deepEqual(keyCaps('Space', 'mac', words(de)), [['Leertaste']]);
	assert.deepEqual(keyCaps('Backspace', 'windows', words(de)), [['Rücktaste']]);
	assert.deepEqual(keyCaps('?', 'linux', words(en)), [['?']]);
	assert.deepEqual(keyCaps(['G', 'H'], 'mac', words(en)), [['G'], ['H']]);
});

test('aria-keyshortcuts names the platform’s modifier, and says no sequence', () => {
	assert.equal(ariaKeys('Mod+K', 'linux'), 'Control+K');
	assert.equal(ariaKeys('Mod+K', 'mac'), 'Meta+K');
	assert.equal(ariaKeys('?', 'linux'), '?');
	assert.equal(ariaKeys(['G', 'H'], 'linux'), undefined);
	assert.equal(ariaKeys(['Escape'], 'linux'), 'Escape');
});
