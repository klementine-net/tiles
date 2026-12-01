/**
 * Focus rings for the keyboard only, also when a script moves focus.
 *
 * Browsers decide `:focus-visible` for a script's `focus()` from the last interaction, and with
 * no interaction yet (a sheet or the Jetzt prompt that is open on load, a story) they show the
 * ring. Planner moves focus on purpose (into a sheet, onto „Zurücklegen“, back to the matrix), so
 * a ring would appear on mount although nobody used a key.
 *
 * This tracks the input modality on the document: a key press (no Ctrl/Alt/Meta) means
 * keyboard, a pointer press means pointer, nothing yet means pointer. A shortcut with a modifier
 * (Alt+T, Ctrl/⌘+K) leaves the modality alone unless it moves focus: focus that arrives within a
 * second of it (and before any pointer press) is keyboard focus, so the toast, dialog or row it
 * lands on shows its ring at once. Ctrl+C, Ctrl+Z and the like move no focus and change nothing.
 * When focus arrives while
 * the modality is not the keyboard, the element gets `data-quiet-focus` and theme.css hides its
 * ring (outline, ::before/::after outlines, a child face's outline). The first key press
 * removes it again, so the ring is there the moment someone navigates by keyboard. Text fields
 * are left alone: they show their ring for any input, as browsers do.
 *
 * It also writes the last input on `<html>` as `data-modality="keyboard" | "pointer"`: a key
 * press (no Ctrl/Alt/Meta), or a modifier shortcut that moves focus, means keyboard; a pointer
 * press, or a mouse that actually moves, means pointer. Menus, selects and the command list highlight a row for both the arrow keys
 * and the pointer; they show the focus ring on the highlighted row only under
 * `[data-modality=keyboard]` (Tailwind: `in-data-[modality=keyboard]:`), and keep the pointer's
 * plain recess otherwise. Before any input the attribute says `pointer`.
 *
 * Install once per document: the app's root layout and Storybook's preview do.
 *
 * @returns the uninstall function.
 */
export function installFocusModality(doc: Document = document): () => void {
	let keyboard = false;
	const QUIET = 'data-quiet-focus';
	const root = doc.documentElement;
	const setModality = (value: 'keyboard' | 'pointer') => {
		if (root.dataset.modality !== value) root.dataset.modality = value;
	};
	setModality('pointer');

	const isTextField = (el: Element) =>
		el.matches('input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=range]), textarea, select, [contenteditable]:not([contenteditable=false])');

	// When the last shortcut with a modifier went down: focus that follows it is keyboard focus.
	let shortcutAt = -Infinity;
	const SHORTCUT_MS = 1000;
	const MODIFIERS = new Set(['Control', 'Alt', 'AltGraph', 'Meta', 'Shift', 'OS']);

	const onKey = (e: KeyboardEvent) => {
		if (e.ctrlKey || e.altKey || e.metaKey) {
			// A modifier alone is not a shortcut yet; Ctrl+C changes nothing until focus moves.
			if (!MODIFIERS.has(e.key)) shortcutAt = e.timeStamp || performance.now();
			return;
		}
		keyboard = true;
		setModality('keyboard');
		doc.activeElement?.removeAttribute(QUIET);
	};
	const onPointer = () => {
		keyboard = false;
		shortcutAt = -Infinity;
		setModality('pointer');
	};
	// A mouse that moves takes the highlight back (a row under it lights up); a pointermove
	// without movement (a scroll, a layout shift under a still mouse) does not.
	const onPointerMove = (e: PointerEvent) => {
		if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) setModality('pointer');
	};
	const onFocusIn = (e: FocusEvent) => {
		const el = e.target;
		if (!(el instanceof Element)) return;
		// Focus moved by a modifier shortcut (Alt+T onto a toast, Ctrl+K into Quick Find): keyboard.
		if (!keyboard && (e.timeStamp || performance.now()) - shortcutAt < SHORTCUT_MS) {
			keyboard = true;
			setModality('keyboard');
		}
		if (keyboard || isTextField(el)) return;
		el.setAttribute(QUIET, '');
	};
	const onFocusOut = (e: FocusEvent) => {
		if (e.target instanceof Element) e.target.removeAttribute(QUIET);
	};

	doc.addEventListener('keydown', onKey, true);
	doc.addEventListener('pointerdown', onPointer, true);
	doc.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
	doc.addEventListener('focusin', onFocusIn, true);
	doc.addEventListener('focusout', onFocusOut, true);
	// Focus that arrived before installing (an autofocus during hydration) is quiet too.
	if (doc.activeElement && doc.activeElement !== doc.body && !isTextField(doc.activeElement)) {
		doc.activeElement.setAttribute(QUIET, '');
	}
	return () => {
		doc.removeEventListener('keydown', onKey, true);
		doc.removeEventListener('pointerdown', onPointer, true);
		doc.removeEventListener('pointermove', onPointerMove, true);
		doc.removeEventListener('focusin', onFocusIn, true);
		doc.removeEventListener('focusout', onFocusOut, true);
		delete root.dataset.modality;
	};
}
