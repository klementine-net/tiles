import { getContext, hasContext, setContext } from 'svelte';
import type { ChainedCommands } from '@tiptap/core';

// Between EditorToolbar and its parts (not exported: the parts are the API).
export type EditorToolbarContext = {
	/** The link field is open in place of the keys. */
	readonly linkEditing: boolean;
	/** The address the link field starts with (the link under the selection, or empty). */
	readonly linkDraft: string;
	/** Opens the link field (the Link key, Mod+K). */
	editLink: () => void;
	/** Closes the link field; with `href` it links the selection (an empty one unlinks it). */
	endLink: (result?: { href: string | null }) => void;
	/**
	 * Runs a command on the selection. From the pointer the text keeps focus; from the keyboard
	 * focus stays on the key, so several keys can be pressed in a row.
	 */
	run: (fromKeyboard: boolean, command: (chain: ChainedCommands) => ChainedCommands) => void;
	/** A menu of the bar is open (it keeps the bar up while focus is inside it). */
	setMenuOpen: (open: boolean) => void;
	/** Hides the bar until the selection changes; focus goes back to the text. */
	dismiss: () => void;
};

const KEY = Symbol('klementine-ui.editor-toolbar');

export function setEditorToolbar(context: EditorToolbarContext) {
	setContext(KEY, context);
}

export function getEditorToolbar(part: string): EditorToolbarContext {
	if (!hasContext(KEY)) throw new Error(`<${part}> must be used inside <EditorToolbar>`);
	return getContext(KEY);
}
