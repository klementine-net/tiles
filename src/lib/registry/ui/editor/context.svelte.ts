import { getContext, hasContext, setContext } from 'svelte';
import type { Editor } from '@tiptap/core';

/*
 * Between the Editor and its parts (not exported: the parts are the API). The root owns the TipTap
 * instance; EditorContent mounts it; the toolbar and the block menu read its state.
 *
 * TipTap's state is not reactive, so the root bumps `tick` on every transaction (and on focus
 * and blur): a part that derives from the editor reads `tick` first and recomputes with it.
 */
export class EditorContext {
	/** The TipTap editor, from the root's first effect until it unmounts (null on the server). */
	editor = $state.raw<Editor | null>(null);
	/** Bumped on every transaction, focus and blur. */
	tick = $state(0);
	/** Whether the text can be changed (the root's `readonly`, inverted). */
	editable = $state(true);
	/** The textbox's own attributes (its name, its description), set by EditorContent. */
	textboxAttributes = $state<Record<string, string>>({});
	/** While a menu of the text is open (the block menu): the textbox as its combobox (`aria-expanded`, …). */
	popupAttributes = $state<Record<string, string>>({});
	/** The block menu is open: the selection toolbar stays away meanwhile. */
	blockMenuOpen = $state(false);
	/** Marks every floating part of this editor (`data-editor-owner`), so focus inside them counts as inside the editor. */
	readonly id: string;

	constructor(id: string) {
		this.id = id;
	}

	/** The mounted textbox (TipTap's element), or null before EditorContent mounts it. */
	textbox(): HTMLElement | null {
		const editor = this.editor;
		if (!editor || editor.isDestroyed) return null;
		try {
			return editor.view.dom ?? null;
		} catch {
			return null;
		}
	}

	/** Whether focus is in the text or in one of this editor's floating parts (toolbar, its menu, the block menu). */
	focusWithin() {
		const active = document.activeElement;
		if (!active) return false;
		// The element, not TipTap's isFocused: that follows focus events, which a window without
		// focus (a background tab, a test) never sends.
		if (this.textbox()?.contains(active)) return true;
		return !!active.closest(`[data-editor-owner="${this.id}"]`);
	}
}

const KEY = Symbol('klementine-ui.editor');

export function setEditorContext(context: EditorContext) {
	return setContext(KEY, context);
}

export function getEditorContext(part: string): EditorContext {
	if (!hasContext(KEY)) throw new Error(`<${part}> must be used inside <Editor>`);
	return getContext(KEY);
}
