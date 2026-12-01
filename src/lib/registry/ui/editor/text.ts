import type { JSONContent } from '@tiptap/core';

/** The document the Editor binds: ProseMirror's JSON (`{ type: 'doc', content: [...] }`). */
export type EditorDoc = JSONContent;

/** An empty document: one empty paragraph. */
export const emptyDoc = (): EditorDoc => ({ type: 'doc', content: [{ type: 'paragraph' }] });

// A node holding text directly (a paragraph, a heading, a code block): its pieces join without a
// separator. Anything else holds blocks: one line each.
function isTextBlock(node: JSONContent) {
	return !!node.content?.some((child) => child.type === 'text' || child.type === 'hardBreak');
}

function textOf(node: JSONContent): string {
	if (node.type === 'text') return node.text ?? '';
	if (node.type === 'hardBreak') return '\n';
	const children = node.content ?? [];
	if (isTextBlock(node)) return children.map(textOf).join('');
	return children
		.map(textOf)
		.filter((line) => line.trim() !== '')
		.join('\n');
}

/**
 * The plain-text mirror of a document, for search, previews and a title: one line per block,
 * empty blocks left out, no markdown signs (no `#`, `-`, `[ ]`), marks dropped, a hard break as a
 * line break. Pure: no editor, no DOM, any JSON shape (an unknown node contributes its text).
 *
 * @example
 * editorText(note.body).split('\n')[0] // the first line, as a title
 */
export function editorText(doc: EditorDoc | null | undefined): string {
	if (!doc) return '';
	return textOf(doc);
}

/**
 * Whether a document says nothing: no text at all (whitespace counts as none). An empty to-do or
 * a divider on its own is empty too, so a „Speichern“ can stay off. MECE with `editorText`:
 * `editorEmpty(doc) === (editorText(doc).trim() === '')`.
 */
export function editorEmpty(doc: EditorDoc | null | undefined): boolean {
	return editorText(doc).trim() === '';
}
