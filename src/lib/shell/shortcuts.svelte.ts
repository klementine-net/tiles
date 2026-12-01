import { getContext, setContext, untrack } from 'svelte';

/** The words for the named keys, as the sheet shows them (Paraglide's `m.key_*`). */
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

/**
 * Keyboard shortcuts: single keys (`?`), chords
 * (`g p`: g, then p within a second) and modifier keys (`mod+k`: ⌘ on a Mac, Ctrl elsewhere;
 * `shift+`, `alt+` too). Nothing fires while the person types (inputs, textareas, selects,
 * contenteditable) except a ⌘/Ctrl one (⌘K from a field), nor on an event something else
 * already handled. The registry knows what is
 * registered, so `ShortcutsSheet` can list it, grouped.
 *
 * @example
 * // root layout: one registry for the app (the sheet lists it)
 * const shortcuts = provideShortcuts();
 * // a page: registered for the component's lifetime
 * createShortcuts([
 *   { keys: 'g p', label: m.go_profile(), group: m.navigation(), run: () => goto('/profile') },
 *   { keys: 'mod+k', label: m.ask(), run: () => (open = true) }
 * ]);
 */
export type ShortcutDef = {
	/** The keys: `?`, `g p`, `mod+k`, `shift+n`, `escape`, `enter`, `space`, `arrowdown`, … */
	keys: string;
	/** What it does, as the sheet lists it. */
	label: string;
	/** The sheet's heading it sits under; the shell's „General“ when left out. */
	group?: string;
	/** Runs it (the event is already `preventDefault`ed). */
	run: (event: KeyboardEvent) => void;
	/** Left out of the sheet (the sheet's own `?`, a duplicate binding). */
	hidden?: boolean;
};

/** One key press as a chord step: which key, with which modifiers. */
export type KeyStep = { key: string; mod: boolean; shift: boolean; alt: boolean };

/** How long a chord waits for its next key. */
export const CHORD_TIMEOUT_MS = 1000;

const KEY_ALIASES: Readonly<Record<string, string>> = {
	esc: 'escape',
	return: 'enter',
	' ': 'space',
	spacebar: 'space',
	up: 'arrowup',
	down: 'arrowdown',
	left: 'arrowleft',
	right: 'arrowright',
	cmd: 'mod',
	command: 'mod',
	meta: 'mod',
	ctrl: 'mod',
	control: 'mod',
	option: 'alt'
};

const normalizeKey = (key: string) => {
	const lower = key.toLowerCase();
	return KEY_ALIASES[lower] ?? lower;
};

/** `mod+shift+k` → one step; `g p` → two. Exported for tests and the sheet. */
export function parseKeys(keys: string): KeyStep[] {
	return keys
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.map((combo) => {
			const step: KeyStep = { key: '', mod: false, shift: false, alt: false };
			for (const part of combo.split('+').map(normalizeKey)) {
				if (part === 'mod') step.mod = true;
				else if (part === 'shift') step.shift = true;
				else if (part === 'alt') step.alt = true;
				else step.key = part;
			}
			return step;
		});
}

/** Whether this is a Mac (⌘ is `mod`); false on the server. */
export function isMac(): boolean {
	if (typeof navigator === 'undefined') return false;
	const platform =
		(navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
		navigator.platform ??
		'';
	return /mac|iphone|ipad|ipod/i.test(platform);
}

/** The step a keyboard event is, or null for a bare modifier press. */
export function stepOf(event: KeyboardEvent): KeyStep | null {
	const raw = event.key;
	if (['Shift', 'Control', 'Alt', 'Meta', 'Dead', 'Unidentified'].includes(raw)) return null;
	const mac = isMac();
	return {
		key: normalizeKey(raw),
		mod: mac ? event.metaKey : event.ctrlKey,
		// A printable key already carries its shift (`?` is shift+/): the modifier matters for
		// letters and named keys only.
		shift: raw.length === 1 && !/^[a-z]$/i.test(raw) ? false : event.shiftKey,
		alt: event.altKey
	};
}

const sameStep = (a: KeyStep, b: KeyStep) =>
	a.key === b.key && a.mod === b.mod && a.shift === b.shift && a.alt === b.alt;

/** Whether the person is typing there: a shortcut must not fire. */
export function isTyping(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable) return true;
	// The block editor's own layers (its selection toolbar, its / menu) own the keys while focused.
	if (target.closest('[data-editor-owner]')) return true;
	const tag = target.tagName;
	if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
	if (tag === 'INPUT') {
		const type = (target as HTMLInputElement).type;
		return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'file', 'color'].includes(
			type
		);
	}
	return false;
}

/** The controls Space and Enter press when focused: a plain Space or Enter is theirs. */
const ACTIVATES =
	'button, a[href], summary, select, input, textarea, [contenteditable], [role="button"], [role="checkbox"], [role="switch"], [role="radio"], [role="menuitem"], [role="option"], [role="tab"], [role="link"]';

/** Whether a plain Space or Enter belongs to the focused control (it presses it). */
export function ownsActivation(target: EventTarget | null): boolean {
	return target instanceof Element && target.closest(ACTIVATES) !== null;
}

/** One registered shortcut, with its parsed steps. */
export type ShortcutEntry = ShortcutDef & { steps: KeyStep[] };

/**
 * The shortcuts registered right now, and the one keydown listener on `window` that fires them
 * (attached while something is registered). Reactive: the sheet lists `entries` live.
 */
export class ShortcutRegistry {
	#entries = $state.raw<ShortcutEntry[]>([]);
	#pending: KeyStep[] = [];
	#timer: ReturnType<typeof setTimeout> | undefined;
	#listening = false;

	/** Everything registered, in registration order (later ones win on the same keys). */
	get entries(): readonly ShortcutEntry[] {
		return this.#entries;
	}

	/**
	 * Registers these; returns the function that removes them again. Safe inside an `$effect`:
	 * the list is read untracked, so registering never re-runs the effect that registers.
	 */
	add(defs: ShortcutDef[]): () => void {
		const added = defs.map((def) => ({ ...def, steps: parseKeys(def.keys) }));
		untrack(() => {
			this.#entries = [...this.#entries, ...added];
		});
		this.#listen();
		return () => {
			untrack(() => {
				this.#entries = this.#entries.filter((entry) => !added.includes(entry));
				if (this.#entries.length === 0) this.#unlisten();
			});
		};
	}

	/** Feeds one keydown; fires a match, or keeps a chord's first key for a second. */
	handle = (event: KeyboardEvent) => {
		if (event.defaultPrevented || event.isComposing || event.repeat) return;
		const step = stepOf(event);
		if (!step) return;
		// A plain key is the field's while typing; a ⌘/Ctrl key (⌘K) reaches through.
		if (!step.mod && isTyping(event.target)) return;
		// A plain Space or Enter presses the focused button, link or box: never a shortcut then.
		if (!step.mod && (step.key === 'space' || step.key === 'enter') && ownsActivation(event.target))
			return;
		const sequence = [...this.#pending, step];
		this.#clearPending();
		const matches = (entry: ShortcutEntry) =>
			entry.steps.length >= sequence.length &&
			sequence.every((s, i) => sameStep(s, entry.steps[i]));
		const exact = this.#entries.findLast((e) => e.steps.length === sequence.length && matches(e));
		if (exact) {
			event.preventDefault();
			exact.run(event);
			return;
		}
		if (this.#entries.some((e) => e.steps.length > sequence.length && matches(e))) {
			event.preventDefault();
			this.#pending = sequence;
			this.#timer = setTimeout(() => this.#clearPending(), CHORD_TIMEOUT_MS);
		}
	};

	#clearPending() {
		this.#pending = [];
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = undefined;
	}

	#listen() {
		if (this.#listening || typeof window === 'undefined') return;
		window.addEventListener('keydown', this.handle);
		this.#listening = true;
	}

	#unlisten() {
		if (!this.#listening) return;
		window.removeEventListener('keydown', this.handle);
		this.#listening = false;
		this.#clearPending();
	}
}

const KEY = Symbol('tiles.shortcuts');

/** The root layout makes the app's one registry (the sheet lists it); components share it. */
export function provideShortcuts(): ShortcutRegistry {
	const registry = new ShortcutRegistry();
	setContext(KEY, registry);
	return registry;
}

let detached: ShortcutRegistry | undefined;

/**
 * The app's registry (`provideShortcuts` in the root layout); without one, a shared fallback, so
 * shortcuts work in a story or an app that hasn't adopted the registry yet.
 */
export function useShortcuts(): ShortcutRegistry {
	const provided = getContext<ShortcutRegistry | undefined>(KEY);
	if (provided) return provided;
	detached ??= new ShortcutRegistry();
	return detached;
}

/**
 * Registers shortcuts for the calling component's lifetime (call during init). A function is
 * read reactively: when its result changes, the old ones are replaced.
 */
export function createShortcuts(defs: ShortcutDef[] | (() => ShortcutDef[])): ShortcutRegistry {
	const registry = useShortcuts();
	$effect(() => registry.add(typeof defs === 'function' ? defs() : defs));
	return registry;
}

const NAMED_CAPS: Readonly<Record<string, keyof KeyWords | string>> = {
	escape: 'key_escape',
	enter: 'key_enter',
	space: 'key_space',
	backspace: 'key_backspace',
	arrowup: '↑',
	arrowdown: '↓',
	arrowleft: '←',
	arrowright: '→',
	tab: 'Tab',
	delete: 'Del',
	pageup: 'PgUp',
	pagedown: 'PgDn'
};

/**
 * A chord as key caps for the sheet: one list of caps per step (`mod+k` → [['⌘', 'K']] on a
 * Mac, [['Ctrl', 'K']] elsewhere; `g p` → [['G'], ['P']]). `t` supplies the named keys' words.
 */
export function formatSteps(steps: KeyStep[], t: KeyWords): string[][] {
	const mac = isMac();
	return steps.map((step) => {
		const caps: string[] = [];
		if (step.mod) caps.push(mac ? t.key_mod_mac : t.key_mod);
		if (step.alt) caps.push(mac ? '⌥' : t.key_alt);
		if (step.shift) caps.push(mac ? '⇧' : t.key_shift);
		const named = NAMED_CAPS[step.key];
		caps.push(
			named === undefined
				? step.key.length === 1
					? step.key.toUpperCase()
					: step.key
				: named in t
					? t[named as keyof KeyWords]
					: named
		);
		return caps;
	});
}
