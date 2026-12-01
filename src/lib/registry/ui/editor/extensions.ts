import { Extension, type Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';

/*
 * Enter and Backspace as in Notion, where TipTap's defaults differ:
 * - Backspace at the start of a heading turns it into text (instead of joining the line above);
 *   at the start of a quote's first line it leaves the quote.
 * - Enter on an empty line of a quote ends the quote.
 * - Mod+Enter ticks or unticks the to-do the caret is in.
 * Lists already behave so (TipTap's list keymap: Enter on an empty item leaves the list,
 * Backspace at an item's start lifts it); code blocks end on a third Enter or ↓ at their end.
 */
const BlockKeys = Extension.create({
	name: 'klementineBlockKeys',
	priority: 110,
	addKeyboardShortcuts() {
		return {
			Backspace: ({ editor }) => {
				const { selection } = editor.state;
				const { $from } = selection;
				if (!selection.empty || $from.parentOffset !== 0) return false;
				if ($from.parent.type.name === 'heading') return editor.commands.setParagraph();
				if ($from.depth >= 2 && $from.node(-1).type.name === 'blockquote' && $from.index(-1) === 0)
					return editor.commands.lift('blockquote');
				return false;
			},
			Enter: ({ editor }) => {
				const { selection } = editor.state;
				const { $from } = selection;
				if (!selection.empty || $from.parent.content.size !== 0) return false;
				if ($from.depth >= 2 && $from.node(-1).type.name === 'blockquote') return editor.commands.lift('blockquote');
				return false;
			},
			'Mod-Enter': ({ editor }) => {
				const { $from } = editor.state.selection;
				for (let depth = $from.depth; depth > 0; depth--) {
					const node = $from.node(depth);
					if (node.type.name !== 'taskItem') continue;
					const pos = $from.before(depth);
					return editor
						.chain()
						.command(({ tr }) => {
							tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: !node.attrs.checked });
							return true;
						})
						.run();
				}
				return false;
			}
		};
	}
});

/**
 * The extensions every Klementine editor runs: StarterKit (paragraphs, headings 1–3, lists,
 * quote, code, divider, bold, italic, strikethrough, inline code, hard break, undo; its markdown
 * input rules: `# `, `- `, `1. `, `> `, ``` ``` ```, `---`, `**…**`, `*…*`, `~~…~~`, `` `…` ``),
 * links (typed or pasted addresses become links, a pasted address over a selection links it,
 * http(s) / mailto / tel only), the to-do list (`[] ` or `[x] ` starts one; Tab / Shift+Tab nest
 * it), the placeholder on the empty editor and the Notion-like block keys above. Underline is left
 * out: underlined words read as links here.
 *
 * `placeholder` is read whenever the decorations are drawn, so it can change.
 */
export function editorExtensions(options: { placeholder: () => string }): Extensions {
	return [
		StarterKit.configure({
			heading: { levels: [1, 2, 3] },
			link: false,
			underline: false
		}),
		Link.configure({
			openOnClick: false,
			autolink: true,
			linkOnPaste: true,
			defaultProtocol: 'https',
			protocols: ['mailto', 'tel'],
			HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank', class: null }
		}),
		Placeholder.configure({
			placeholder: () => options.placeholder(),
			showOnlyWhenEditable: true
		}),
		TaskList,
		TaskItem.configure({
			nested: true,
			// TipTap's node view leaves out the data-type its HTML has; the styles key on it.
			HTMLAttributes: { 'data-type': 'taskItem' },
			// The box is named by its own line (no words of ours): a screen reader hears the to-do.
			a11y: { checkboxLabel: (node) => node.textContent }
		}),
		BlockKeys
	];
}
