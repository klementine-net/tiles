import { compactBlock, mergeRuns, runsText, type Block, type Run } from './blocks.ts';

/*
 * A document's blocks as the house editor's content (ProseMirror JSON, the starter kit's nodes)
 * and back. The blocks are flat (a list item has a `level`, a quote is one paragraph); the
 * editor nests (lists in list items, paragraphs in a quote). Every block that holds text, and
 * every divider, carries its block's id as the node attribute `blockId`, so an edit in the
 * editor is an edit of that one block, and a change from elsewhere goes into that one node.
 *
 * Round trip is the rule (tests/document.test.ts): blocks → content → blocks gives the same
 * blocks. Content the blocks cannot hold is flattened on the way back (a second paragraph in a
 * list item becomes another list item, a list inside a quote becomes quote lines).
 */

export type ProseMark = { type: string; attrs?: Record<string, unknown> };
export type ProseNode = {
	type: string;
	attrs?: Record<string, unknown>;
	content?: ProseNode[];
	text?: string;
	marks?: ProseMark[];
};

/** The node attribute that carries a block's id, and the one that marks a table row. */
export const BLOCK_ID = 'blockId';
export const TABLE_ROW = 'tableRow';

/** The editor's nodes that are one block each. */
export const BLOCK_NODES = [
	'paragraph',
	'heading',
	'codeBlock',
	'horizontalRule',
	'picture'
] as const;

/** The attribute of a picture's node that names its file. */
export const PICTURE = 'picture';

const TASK_OPEN = '☐ ';
const TASK_DONE = '☑ ';

const MARK_OF: Record<string, string> = {
	strong: 'bold',
	em: 'italic',
	del: 'strike',
	code: 'code'
};
const RUN_MARK: Record<string, string> = {
	bold: 'strong',
	italic: 'em',
	strike: 'del',
	code: 'code'
};

function inline(runs: Run[]): ProseNode[] {
	const out: ProseNode[] = [];
	for (const run of runs) {
		const marks: ProseMark[] = [];
		for (const mark of run.marks ?? []) if (MARK_OF[mark]) marks.push({ type: MARK_OF[mark] });
		if (run.href) marks.push({ type: 'link', attrs: { href: run.href } });
		run.text.split('\n').forEach((text, i) => {
			if (i > 0) out.push({ type: 'hardBreak' });
			if (text) out.push({ type: 'text', text, ...(marks.length ? { marks } : {}) });
		});
	}
	return out;
}

const textblock = (
	type: string,
	block: Block,
	runs: Run[],
	attrs: Record<string, unknown> = {}
) => {
	const content = inline(runs);
	return {
		type,
		attrs: { ...attrs, [BLOCK_ID]: block.id },
		...(content.length ? { content } : {})
	};
};

type ListKind = 'bulletList' | 'orderedList' | 'taskList';

function listKind(block: Block): ListKind {
	if (block.ordered) return 'orderedList';
	return block.text.startsWith(TASK_OPEN) || block.text.startsWith(TASK_DONE)
		? 'taskList'
		: 'bulletList';
}

/** A list item's runs without the ☐/☑ its text starts with. */
function withoutBox(runs: Run[]): Run[] {
	const [first, ...rest] = runs;
	if (!first) return runs;
	const text = first.text.slice(TASK_OPEN.length);
	return text ? [{ ...first, text }, ...rest] : rest;
}

/** The blocks as the editor's document. */
export function blocksToProse(blocks: Block[]): ProseNode {
	const content: ProseNode[] = [];
	/** The open lists, outermost first. */
	let lists: { kind: ListKind; node: ProseNode }[] = [];
	let quote: ProseNode | null = null;
	for (const block of blocks) {
		if (block.type !== 'list-item') lists = [];
		if (block.type !== 'quote') quote = null;
		switch (block.type) {
			case 'paragraph':
				content.push(textblock('paragraph', block, block.runs));
				break;
			case 'table-row':
				content.push(textblock('paragraph', block, block.runs, { [TABLE_ROW]: block.level ?? 1 }));
				break;
			case 'heading':
				content.push(textblock('heading', block, block.runs, { level: block.level ?? 1 }));
				break;
			case 'quote':
				if (!quote) {
					quote = { type: 'blockquote', content: [] };
					content.push(quote);
				}
				quote.content!.push(textblock('paragraph', block, block.runs));
				break;
			case 'code':
				content.push({
					type: 'codeBlock',
					attrs: { language: block.lang ?? null, [BLOCK_ID]: block.id },
					...(block.text ? { content: [{ type: 'text', text: block.text }] } : {})
				});
				break;
			case 'hr':
				content.push({ type: 'horizontalRule', attrs: { [BLOCK_ID]: block.id } });
				break;
			case 'picture':
				content.push({
					type: 'picture',
					attrs: { [PICTURE]: block.picture, [BLOCK_ID]: block.id },
					...(block.text ? { content: [{ type: 'text', text: block.text }] } : {})
				});
				break;
			case 'list-item': {
				const kind = listKind(block);
				// A level can only go one deeper than the list it is in.
				const level = Math.min(block.level ?? 0, lists.length);
				lists = lists.slice(0, level + 1);
				if (lists[level] && lists[level].kind !== kind) lists = lists.slice(0, level);
				if (!lists[level]) {
					const node: ProseNode = { type: kind, content: [] };
					const parent = lists[level - 1];
					if (parent) parent.node.content!.at(-1)!.content!.push(node);
					else content.push(node);
					lists[level] = { kind, node };
				}
				const task = kind === 'taskList';
				const item: ProseNode = {
					type: task ? 'taskItem' : 'listItem',
					...(task ? { attrs: { checked: block.text.startsWith(TASK_DONE) } } : {}),
					content: [textblock('paragraph', block, task ? withoutBox(block.runs) : block.runs)]
				};
				lists[level].node.content!.push(item);
				break;
			}
		}
	}
	return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

function runsOf(nodes: ProseNode[] | undefined): Run[] {
	const runs: Run[] = [];
	for (const node of nodes ?? []) {
		if (node.type === 'hardBreak') runs.push({ text: '\n' });
		else if (node.type === 'text' && node.text) {
			const marks = (node.marks ?? []).map((m) => RUN_MARK[m.type]).filter(Boolean);
			const link = node.marks?.find((m) => m.type === 'link');
			const href = typeof link?.attrs?.href === 'string' ? link.attrs.href : undefined;
			runs.push({ text: node.text, ...(marks.length ? { marks } : {}), ...(href ? { href } : {}) });
		} else if (node.content) runs.push(...runsOf(node.content));
	}
	return mergeRuns(runs);
}

const idOf = (node: ProseNode) =>
	typeof node.attrs?.[BLOCK_ID] === 'string' ? (node.attrs[BLOCK_ID] as string) : '';

function make(
	node: ProseNode,
	type: Block['type'],
	runs: Run[],
	extra: Partial<Block> = {}
): Block {
	return compactBlock({ id: idOf(node), type, runs, text: runsText(runs), ...extra });
}

/**
 * The editor's document as blocks, in reading order. A text block without an id gets an empty
 * one (the editor gives every new node an id before this runs; tests may not).
 */
export function proseToBlocks(doc: ProseNode): Block[] {
	const out: Block[] = [];
	const list = (node: ProseNode, level: number) => {
		const ordered = node.type === 'orderedList';
		const task = node.type === 'taskList';
		for (const item of node.content ?? []) {
			let first = true;
			for (const child of item.content ?? []) {
				if (
					child.type === 'bulletList' ||
					child.type === 'orderedList' ||
					child.type === 'taskList'
				) {
					list(child, level + 1);
					continue;
				}
				let runs = runsOf(child.content);
				if (task && first) {
					runs = mergeRuns([{ text: item.attrs?.checked ? TASK_DONE : TASK_OPEN }, ...runs]);
				}
				out.push(make(child, 'list-item', runs, { level, ordered }));
				first = false;
			}
		}
	};
	const quoteLines = (node: ProseNode) => {
		for (const child of node.content ?? []) {
			if (
				child.content?.some((c) => c.type === 'text' || c.type === 'hardBreak') ||
				!child.content
			) {
				out.push(make(child, 'quote', runsOf(child.content)));
			} else quoteLines(child);
		}
	};
	for (const node of doc.content ?? []) {
		switch (node.type) {
			case 'paragraph': {
				const row = node.attrs?.[TABLE_ROW];
				out.push(
					typeof row === 'number'
						? make(node, 'table-row', runsOf(node.content), { level: row })
						: make(node, 'paragraph', runsOf(node.content))
				);
				break;
			}
			case 'heading':
				out.push(
					make(node, 'heading', runsOf(node.content), { level: Number(node.attrs?.level ?? 1) })
				);
				break;
			case 'blockquote':
				quoteLines(node);
				break;
			case 'codeBlock': {
				const text = (node.content ?? []).map((n) => n.text ?? '').join('');
				const lang =
					typeof node.attrs?.language === 'string' && node.attrs.language
						? node.attrs.language
						: undefined;
				out.push(
					compactBlock({ id: idOf(node), type: 'code', runs: text ? [{ text }] : [], text, lang })
				);
				break;
			}
			case 'horizontalRule':
				out.push({ id: idOf(node), type: 'hr', runs: [], text: '' });
				break;
			case 'picture':
				out.push(
					make(node, 'picture', runsOf(node.content), { picture: String(node.attrs?.[PICTURE]) })
				);
				break;
			case 'bulletList':
			case 'orderedList':
			case 'taskList':
				list(node, 0);
				break;
			default:
				out.push(make(node, 'paragraph', runsOf(node.content)));
		}
	}
	return out;
}
