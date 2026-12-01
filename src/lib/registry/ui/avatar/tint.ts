/*
 * Who gets which tint, and which letters. Pure functions: the same name gives the same
 * block on every device, in every list, in any order.
 */

/**
 * Every block an avatar can sit on. No signal red: that family is an app's alarm colour (e.g.
 * Planner: overdue), and a person is never an alarm.
 */
export type AvatarVariant = 'butter' | 'sky' | 'cream' | 'charcoal';

/**
 * The tints a name is hashed across. Charcoal is left out on purpose: it is the contrast
 * block (one per view), and two people landing on it would make a list loud. It stays
 * available as an explicit `variant`.
 *
 * Order is part of the contract: reordering or extending this list re-tints everybody.
 */
export const AVATAR_TINTS = ['butter', 'sky', 'cream'] as const satisfies readonly AvatarVariant[];

// FNV-1a, 32 bit: tiny, stable across engines, spreads short strings well.
function fnv1a(input: string): number {
	let hash = 0x811c9dc5;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return hash >>> 0;
}

/**
 * The tint for a person, from a stable hash of their name (trimmed, case- and
 * Unicode-normalised, so „Ada Lovelace“, „ada lovelace “ and a decomposed „Jürgen“ agree).
 * Never derive it from list position: the same person must keep their colour when the
 * list is filtered or reordered. Case is folded without a locale on purpose, so the same name
 * gets the same tint on every device, whatever its language.
 *
 * @example
 * <Avatar variant={avatarTint('Jonas Becker')}>…</Avatar>
 */
export function avatarTint(name: string): AvatarVariant {
	const key = name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
	return AVATAR_TINTS[fnv1a(key) % AVATAR_TINTS.length];
}

/**
 * The hues a person can have where several work on one thing: their caret, their pointer, the
 * outline of what they picked, their face in a row of who is here (the theme's
 * `--person-<hue>-ink` and `--person-<hue>-wash`). The app hands them out so that the people in
 * one room differ while there are enough, in this order; a sixth person repeats the first.
 *
 * Order is part of the contract: an app that hands out hues by index depends on it.
 *
 * @example
 * <Avatar style="--avatar-bg: var(--person-{hue}-wash); --avatar-ink: var(--person-{hue}-ink)">…</Avatar>
 */
export const PERSON_HUES = ['blue', 'magenta', 'teal', 'violet', 'green'] as const;

export type PersonHue = (typeof PERSON_HUES)[number];

// The first grapheme, so „Ölaf“ gives „Ö“ even when the umlaut is a combining mark. Grapheme
// boundaries are the same in every language, so the segmenter needs no locale.
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
function first(word: string, locale: string | undefined): string {
	const [g] = segmenter.segment(word);
	if (!g) return '';
	return locale ? g.segment.toLocaleUpperCase(locale) : g.segment.toUpperCase();
}

/**
 * Initials for the fallback: first and last word („Ada Lovelace“ → „AL“,
 * „Anna-Lena von Berg“ → „AB“), one letter for a single name („Mama“ → „M“).
 * Returns an empty string for an empty name. Upper-cased without a locale unless you pass the
 * app's `locale` (it matters for Turkish and Azeri: „ilkay“ → „İ“ with `tr`).
 *
 * @example
 * <AvatarFallback>{avatarInitials('Ada Lovelace')}</AvatarFallback>
 * <AvatarFallback>{avatarInitials('ilkay Gündoğan', 'tr')}</AvatarFallback>
 */
export function avatarInitials(name: string, locale?: string): string {
	const words = name.normalize('NFC').trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return '';
	if (words.length === 1) return first(words[0], locale);
	return first(words[0], locale) + first(words[words.length - 1], locale);
}
