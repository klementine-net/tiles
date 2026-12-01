import type { ChainedCommands, Editor } from '@tiptap/core';

/**
 * The blocks a line can be turned into, MECE: plain text, three heading levels, three kinds of
 * list, a quote, a divider, a code block. The `/` menu inserts them; the toolbar's menu and
 * toggles switch the current line between them.
 */
export type EditorBlock =
	| 'paragraph'
	| 'heading-1'
	| 'heading-2'
	| 'heading-3'
	| 'bullet-list'
	| 'ordered-list'
	| 'task-list'
	| 'blockquote'
	| 'divider'
	| 'code-block';

/**
 * The kinds a text block itself can be (what the toolbar's menu chooses between): text, a heading,
 * code. Lists and the quote wrap a text block; they are toggles of their own.
 */
export type EditorTextBlock = 'paragraph' | 'heading-1' | 'heading-2' | 'heading-3' | 'code-block';

/** What a toolbar toggle switches: a mark on the selected words, or a wrapper / kind of the line. */
export type EditorFormat =
	| 'bold'
	| 'italic'
	| 'strike'
	| 'code'
	| 'link'
	| 'bullet-list'
	| 'ordered-list'
	| 'task-list'
	| 'blockquote'
	| 'code-block';

const LEVEL = { 'heading-1': 1, 'heading-2': 2, 'heading-3': 3 } as const;

// The current line becomes `block`. Lists and the quote wrap it; text, headings and code replace
// its kind (and leave a list or quote first, as Notion does: „Text“ means plain text).
export function setBlock(chain: ChainedCommands, block: EditorBlock): ChainedCommands {
	switch (block) {
		case 'paragraph':
			return chain.clearNodes();
		case 'heading-1':
		case 'heading-2':
		case 'heading-3':
			return chain.clearNodes().setHeading({ level: LEVEL[block] });
		case 'code-block':
			return chain.clearNodes().setCodeBlock();
		case 'bullet-list':
			return chain.clearNodes().toggleBulletList();
		case 'ordered-list':
			return chain.clearNodes().toggleOrderedList();
		case 'task-list':
			return chain.clearNodes().toggleTaskList();
		case 'blockquote':
			return chain.clearNodes().setBlockquote();
		case 'divider':
			return chain.setHorizontalRule();
	}
}

/** The kind of the text block the selection starts in. */
export function currentTextBlock(editor: Editor): EditorTextBlock {
	const node = editor.state.selection.$from.parent;
	if (node.type.name === 'codeBlock') return 'code-block';
	if (node.type.name === 'heading') {
		const level = node.attrs.level as number;
		if (level === 1 || level === 2 || level === 3) return `heading-${level}`;
	}
	return 'paragraph';
}

const NAME: Record<EditorFormat, string> = {
	bold: 'bold',
	italic: 'italic',
	strike: 'strike',
	code: 'code',
	link: 'link',
	'bullet-list': 'bulletList',
	'ordered-list': 'orderedList',
	'task-list': 'taskList',
	blockquote: 'blockquote',
	'code-block': 'codeBlock'
};

/** Whether `format` is on for the selection (a mark on it, or a wrapper / kind around it). */
export function formatActive(editor: Editor, format: EditorFormat) {
	return editor.isActive(NAME[format]);
}

// Turns `format` on or off for the selection. The link is not a toggle (it needs an address):
// EditorToolbarToggle opens the link field instead.
export function toggleFormat(chain: ChainedCommands, format: Exclude<EditorFormat, 'link'>): ChainedCommands {
	switch (format) {
		case 'bold':
			return chain.toggleBold();
		case 'italic':
			return chain.toggleItalic();
		case 'strike':
			return chain.toggleStrike();
		case 'code':
			return chain.toggleCode();
		case 'bullet-list':
			return chain.toggleBulletList();
		case 'ordered-list':
			return chain.toggleOrderedList();
		case 'task-list':
			return chain.toggleTaskList();
		case 'blockquote':
			return chain.toggleBlockquote();
		case 'code-block':
			return chain.toggleCodeBlock();
	}
}

/**
 * An address as typed into the link field: a scheme is kept, a bare host gets `https://`.
 * Only http(s), mailto and tel survive; anything else (javascript:, data:) becomes null.
 */
export function linkHref(input: string): string | null {
	const text = input.trim();
	if (!text) return null;
	if (/^(https?:\/\/|mailto:|tel:)/i.test(text)) return text;
	if (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^:/]+:\d/.test(text)) return null;
	if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(text)) return `mailto:${text}`;
	return `https://${text}`;
}
