import { Extension, type Editor } from '@tiptap/core';
import { Node as ProseMirrorNode, Slice, type Fragment } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { WRITING_MS, type Caret } from '../../live/presence.ts';
import type { Store } from '@klementine/svelte-draw/core';
import type { Block } from './blocks.ts';
import { placeBlocks } from './diff.ts';
import { textOffset, textPos } from './text-offsets.ts';
import { BLOCK_ID, BLOCK_NODES, TABLE_ROW, blocksToProse, proseToBlocks } from './prose.ts';
import { newBlockId, placedBlocks, type BlockRecord } from './records.ts';

/*
 * The house editor on a live document. Two parts:
 *
 * - `blockIds`: every paragraph, heading, code block and divider in the editor carries its
 *   block's id. A new one (Enter, the `/` menu, a paste) gets a fresh id; a copy of an existing
 *   one (a paste of the same paragraph) gets a fresh id too, so ids stay unique.
 * - `bindLiveDocument`: what the person types goes into the document's records as it happens,
 *   one record per changed block (the live sync sends them); what someone else changes goes
 *   into the editor where it belongs, as one replacement of the changed stretch, so the caret
 *   stays where it was, and is never written back as this person's own change. A change that
 *   arrives while the person is composing a character (an input method) waits for the
 *   composition to end.
 */

/** Marks a transaction that brings someone else's change in. */
const REMOTE = 'tilesRemote';

/**
 * A value from outside the editor (who is writing where, whose caret is where), kept in the
 * editor's state so it can be drawn: `set` hands a new one to every view of the editor, before
 * or after it is on the page. Nothing is dispatched when the value is the same as before, nor
 * while a character is being composed (an input method, a dead key): it comes in when the
 * composition ends. Values are compared as JSON.
 */
function fed<T>(key: PluginKey<T>, initial: T) {
	let value = initial;
	let text = JSON.stringify(initial);
	const views = new Set<EditorView>();
	const show = (view: EditorView) => {
		if (view.composing || key.getState(view.state) === value) return;
		view.dispatch(view.state.tr.setMeta(key, value).setMeta('addToHistory', false));
	};
	return {
		state: {
			init: () => value,
			apply: (tr: Transaction, old: T) => (tr.getMeta(key) as T | undefined) ?? old
		},
		view(view: EditorView) {
			views.add(view);
			// What changed before the view was made (after it is made), or while composing.
			const later = () => queueMicrotask(() => views.has(view) && show(view));
			view.dom.addEventListener('compositionend', later);
			later();
			return {
				destroy() {
					views.delete(view);
					view.dom.removeEventListener('compositionend', later);
				}
			};
		},
		set(next: T) {
			const nextText = JSON.stringify(next);
			if (nextText === text) return;
			text = nextText;
			value = next;
			for (const view of views) show(view);
		}
	};
}

/*
 * Taken blocks: while someone else is writing in a block (their presence says so), the block
 * shows their name and this person's typing does not go into it, so two people never write
 * over each other in one paragraph. It frees itself when they pause (WRITING_MS) or leave.
 */
/** Who is writing in a block: the line to show (`label`) and their hue (the block takes its wash). */
export type Taker = { label: string; hue: string };

const taken = new PluginKey<Record<string, Taker>>('tilesTaken');

/**
 * The taken blocks of one editor: put `extension` among its extensions and call `set` with who
 * is writing where (block id → who) whenever that changes.
 */
export function takenBlocks() {
	const feed = fed<Record<string, Taker>>(taken, {});
	const extension = Extension.create({
		name: 'tilesTaken',
		addProseMirrorPlugins() {
			return [
				new Plugin<Record<string, Taker>>({
					key: taken,
					state: feed.state,
					view: feed.view,
					props: {
						decorations(state) {
							const names = taken.getState(state) ?? {};
							const marks: Decoration[] = [];
							for (const [id, { pos, node }] of blocksIn(state.doc, names)) {
								marks.push(
									Decoration.node(pos, pos + node.nodeSize, {
										class: 'block-taken',
										title: names[id].label,
										style: `--taken-wash: var(--person-${names[id].hue}-wash)`
									})
								);
							}
							return marks.length ? DecorationSet.create(state.doc, marks) : null;
						}
					},
					// This person's change goes through only if every taken block comes out of it as
					// it went in (its text, its marks such as bold, its kind), wherever it now sits.
					filterTransaction(tr, state) {
						const names = taken.getState(state) ?? {};
						if (!tr.docChanged || tr.getMeta(REMOTE)) return true;
						const before = blocksIn(state.doc, names);
						if (before.size === 0) return true;
						const after = blocksIn(tr.doc, names);
						for (const [id, was] of before) {
							const now = after.get(id);
							if (!now || !now.node.eq(was.node) || now.around !== was.around) return false;
						}
						return true;
					}
				})
			];
		}
	});
	return { extension, set: feed.set };
}

/**
 * Someone else's caret: who (`id`, `hue`: theirs, see the theme's person hues), what its tab says
 * (`label`), whether they are writing, and where (a block, a place in it).
 */
export type PeerCaret = { id: string; label: string; hue: string; writing: boolean } & Caret;

const carets = new PluginKey<PeerCaret[]>('tilesPeerCarets');

/**
 * A caret as the page shows it: a thin line in the person's ink, their name on a tab above. The
 * tab shows when the caret has moved and fades a moment later (each move makes a new one); it
 * stays while they are writing.
 */
function caretElement({ label: text, hue, writing }: PeerCaret) {
	const caret = document.createElement('span');
	caret.className = 'peer-caret';
	caret.contentEditable = 'false';
	caret.setAttribute('aria-hidden', 'true');
	if (writing) caret.dataset.writing = '';
	caret.style.setProperty('--peer-ink', `var(--person-${hue}-ink)`);
	caret.style.setProperty('--peer-wash', `var(--person-${hue}-wash)`);
	const label = document.createElement('span');
	label.className = 'peer-caret-name';
	label.textContent = text;
	caret.append(label);
	return caret;
}

/**
 * The others' carets in one editor: put `extension` among its extensions and call `set` with
 * where they are whenever that changes. A caret in a block that is not here (yet) is not shown.
 */
export function peerCarets() {
	const feed = fed<PeerCaret[]>(carets, []);
	const extension = Extension.create({
		name: 'tilesPeerCarets',
		addProseMirrorPlugins() {
			return [
				new Plugin<PeerCaret[]>({
					key: carets,
					state: feed.state,
					view: feed.view,
					props: {
						decorations(state) {
							const list = carets.getState(state) ?? [];
							if (list.length === 0) return null;
							const blocks = blocksIn(state.doc, Object.fromEntries(list.map((c) => [c.block, 1])));
							const marks = list.flatMap((caret) => {
								const block = blocks.get(caret.block);
								if (!block || !block.node.isTextblock) return [];
								const pos = block.pos + 1 + Math.min(caret.offset, block.node.content.size);
								return [
									Decoration.widget(pos, () => caretElement(caret), {
										key: JSON.stringify(caret),
										side: -1,
										ignoreSelection: true
									})
								];
							});
							return marks.length ? DecorationSet.create(state.doc, marks) : null;
						}
					}
				})
			];
		}
	});
	return { extension, set: feed.set };
}

/**
 * A passage of a block's text that notes mark: its place in the block's plain text (`start`,
 * `end`), the threads on it (newest last), and whether it is lit or all of them are resolved.
 */
export type Passage = {
	block: string;
	start: number;
	end: number;
	ids: string[];
	active: boolean;
	resolved: boolean;
};

const passages = new PluginKey<Passage[]>('tilesPassages');

/**
 * The notes' passages in one editor, marked as on the paper (`mark[data-notes]`, so the margin
 * measures them the same way): put `extension` among its extensions and call `set` with the
 * passages whenever they change. A passage in a block that is not here (yet) is not marked.
 */
export function notePassages() {
	const feed = fed<Passage[]>(passages, []);
	const extension = Extension.create({
		name: 'tilesPassages',
		addProseMirrorPlugins() {
			return [
				new Plugin<Passage[]>({
					key: passages,
					state: feed.state,
					view: feed.view,
					props: {
						decorations(state) {
							const list = passages.getState(state) ?? [];
							if (list.length === 0) return null;
							const blocks = blocksIn(state.doc, Object.fromEntries(list.map((p) => [p.block, 1])));
							const marks = list.flatMap((passage) => {
								const block = blocks.get(passage.block);
								if (!block || !block.node.isTextblock) return [];
								const from = textPos(block.node, block.pos, passage.start);
								const to = textPos(block.node, block.pos, passage.end);
								if (to <= from) return [];
								return [
									Decoration.inline(from, to, {
										nodeName: 'mark',
										'data-notes': passage.ids.join(' '),
										...(passage.active ? { 'data-active': '' } : {}),
										...(passage.resolved ? { 'data-resolved': '' } : {})
									})
								];
							});
							return marks.length ? DecorationSet.create(state.doc, marks) : null;
						}
					}
				})
			];
		}
	});
	return { extension, set: feed.set };
}

/**
 * The words selected in the editor as a range of one block's plain text (a selection running
 * into the next blocks is cut at the end of its first), with where it is on screen; null when
 * nothing is selected or the editor is not on the page.
 */
export function selectedRange(
	editor: Editor
): { block: string; start: number; end: number; rect: DOMRect } | null {
	const view = viewOf(editor);
	const { from, to, empty, $from } = editor.state.selection;
	if (!view || empty || !$from.parent.isTextblock) return null;
	const id = $from.parent.attrs[BLOCK_ID];
	if (typeof id !== 'string' || !id) return null;
	const start = $from.before();
	const end = Math.min(to, $from.end());
	const a = view.coordsAtPos(from);
	const b = view.coordsAtPos(end);
	return {
		block: id,
		start: textOffset($from.parent, start, from),
		end: textOffset($from.parent, start, end),
		rect: new DOMRect(
			Math.min(a.left, b.left),
			Math.min(a.top, b.top),
			Math.abs(b.right - a.left),
			Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top)
		)
	};
}

/**
 * The blocks of a document whose ids are keys of `ids`, by id: where each starts and what it
 * sits in (the kind and attributes of its list, list item or quote: a to-do's tick is on its
 * list item).
 */
function blocksIn(doc: ProseMirrorNode, ids: Record<string, unknown>) {
	const found = new Map<string, { pos: number; node: ProseMirrorNode; around: string }>();
	if (Object.keys(ids).length === 0) return found;
	doc.descendants((node, pos) => {
		if (!BLOCK_TYPES.has(node.type.name)) return true;
		const id = node.attrs[BLOCK_ID];
		if (typeof id === 'string' && Object.hasOwn(ids, id)) {
			const $pos = doc.resolve(pos);
			const around: string[] = [];
			for (let depth = 1; depth <= $pos.depth; depth++) {
				const parent = $pos.node(depth);
				around.push(`${parent.type.name}${JSON.stringify(parent.attrs)}`);
			}
			found.set(id, { pos, node, around: around.join('/') });
		}
		return false;
	});
	return found;
}

/** Where the caret is: the block it is in and its place in that block, if any. */
function caretOf(editor: Editor): Caret | null {
	const { $head } = editor.state.selection;
	for (let depth = $head.depth; depth > 0; depth--) {
		const id = $head.node(depth).attrs[BLOCK_ID];
		if (typeof id === 'string' && id) return { block: id, offset: $head.pos - $head.start(depth) };
	}
	return null;
}

export function blockIds(makeId: () => string = newBlockId) {
	return Extension.create({
		name: 'tilesBlockIds',
		addGlobalAttributes() {
			return [
				{
					types: [...BLOCK_NODES],
					attributes: {
						[BLOCK_ID]: {
							default: null,
							// A split makes a new block: it must not take the old one's id.
							keepOnSplit: false,
							parseHTML: (el) => el.getAttribute('data-block-id'),
							renderHTML: (attrs) =>
								attrs[BLOCK_ID] ? { 'data-block-id': String(attrs[BLOCK_ID]) } : {}
						}
					}
				},
				{
					types: ['paragraph'],
					attributes: {
						[TABLE_ROW]: {
							default: null,
							keepOnSplit: true,
							parseHTML: (el) => {
								const row = el.getAttribute('data-table-row');
								return row === null ? null : Number(row);
							},
							renderHTML: (attrs) =>
								typeof attrs[TABLE_ROW] === 'number'
									? { 'data-table-row': String(attrs[TABLE_ROW]) }
									: {}
						}
					}
				}
			];
		},
		addProseMirrorPlugins() {
			const types = new Set<string>(BLOCK_NODES);
			return [
				new Plugin({
					key: new PluginKey('tilesBlockIds'),
					appendTransaction(transactions, _old, state) {
						if (!transactions.some((tr) => tr.docChanged)) return null;
						const seen = new Set<string>();
						let tr: ReturnType<typeof state.tr.setNodeAttribute> | null = null;
						state.doc.descendants((node, pos) => {
							if (!types.has(node.type.name)) return true;
							const id = node.attrs[BLOCK_ID];
							if (typeof id === 'string' && id && !seen.has(id)) seen.add(id);
							else {
								const fresh = makeId();
								seen.add(fresh);
								tr = (tr ?? state.tr).setNodeAttribute(pos, BLOCK_ID, fresh);
							}
							return false;
						});
						return tr;
					}
				})
			];
		}
	});
}

const BLOCK_TYPES = new Set<string>(BLOCK_NODES);

/** The same attributes (a heading's level, a code block's language, a table row's kind). */
function sameAttrs(a: ProseMirrorNode, b: ProseMirrorNode): boolean {
	const keys = new Set([...Object.keys(a.attrs), ...Object.keys(b.attrs)]);
	return [...keys].every((key) => a.attrs[key] === b.attrs[key]);
}

/** Replaces only the stretch where two blocks' contents differ; `at` is where `from` starts. */
function replaceDifference(tr: Transaction, at: number, from: Fragment, to: Fragment) {
	const start = from.findDiffStart(to);
	if (start === null) return;
	const ends = from.findDiffEnd(to);
	if (!ends) return;
	let { a: endA, b: endB } = ends;
	const overlap = start - Math.min(endA, endB);
	if (overlap > 0) {
		endA += overlap;
		endB += overlap;
	}
	tr.replace(at + start, at + endA, new Slice(to.cut(start, endB), 0, 0));
}

/** The same block content (ids and places aside). */
const sameContent = (a: Block, b: Block) =>
	a.type === b.type &&
	(a.level ?? null) === (b.level ?? null) &&
	(a.ordered ?? null) === (b.ordered ?? null) &&
	(a.lang ?? null) === (b.lang ?? null) &&
	(a.picture ?? null) === (b.picture ?? null) &&
	JSON.stringify(a.runs) === JSON.stringify(b.runs);

/**
 * Keeps an editor and a live document's store in step until the returned function is called.
 * The editor should start with `blocksToProse` of the store's blocks and run `blockIds()`.
 */
export function bindLiveDocument(
	editor: Editor,
	store: Store<BlockRecord>,
	on: {
		/** Where this person is writing now (a block's id), or null once they paused. */
		writing?: (blockId: string | null) => void;
		/** Where this person's caret is now, or null once the editor is let go. */
		caret?: (caret: Caret | null) => void;
	} = {}
): () => void {
	let writing: ReturnType<typeof setTimeout> | undefined;
	const wrote = () => {
		on.writing?.(caretOf(editor)?.block ?? null);
		clearTimeout(writing);
		writing = setTimeout(() => on.writing?.(null), WRITING_MS);
	};
	const moved = () => on.caret?.(caretOf(editor));
	/** The person's edit, into the store: changed blocks, new ones between their neighbours, gone ones. */
	function pushLocal() {
		const next = proseToBlocks(editor.getJSON());
		const current = new Map(placedBlocks(store.snapshot()).map((b) => [b.id, b]));
		const kept = next.map((b) => current.get(b.id));
		const changed = new Set<number>();
		next.forEach((b, k) => {
			if (kept[k] && !sameContent(kept[k]!, b)) changed.add(k);
		});
		const present = new Set(next.map((b) => b.id));
		const gone = [...current.keys()].filter((id) => !present.has(id));
		const placed = placeBlocks(next, kept, changed, newBlockId, true);
		if (placed.put.length === 0 && gone.length === 0) return;
		store.transact(() => {
			if (gone.length) store.remove(gone);
			if (placed.put.length) store.put(placed.put);
		}, 'user');
	}

	let waiting = false;
	/** Someone else's change, into the editor: only the stretch that differs is replaced. */
	function pullRemote() {
		if (editor.isDestroyed) return;
		const view = viewOf(editor);
		// Not on the page yet, or composing a character: the change waits.
		if (!view || view.composing) {
			waiting = true;
			return;
		}
		waiting = false;
		const target = ProseMirrorNode.fromJSON(
			editor.schema,
			blocksToProse(placedBlocks(store.snapshot()))
		);
		const tr = editor.state.tr;
		// First each block that is in both, changed in place: only the characters that differ,
		// so a caret elsewhere in the text, or before the change in the same block, stays put.
		const wanted = new Map<string, ProseMirrorNode>();
		target.descendants((node) => {
			if (!BLOCK_TYPES.has(node.type.name)) return true;
			if (typeof node.attrs[BLOCK_ID] === 'string') wanted.set(node.attrs[BLOCK_ID], node);
			return false;
		});
		const here: { node: ProseMirrorNode; pos: number }[] = [];
		tr.doc.descendants((node, pos) => {
			if (!BLOCK_TYPES.has(node.type.name)) return true;
			here.push({ node, pos });
			return false;
		});
		// From the end, so the positions of the blocks before stay valid.
		for (const { node, pos } of here.reverse()) {
			const want = wanted.get(node.attrs[BLOCK_ID]);
			if (!want || want.type !== node.type || want.eq(node)) continue;
			if (!sameAttrs(node, want)) tr.setNodeMarkup(pos, undefined, want.attrs);
			replaceDifference(tr, pos + 1, node.content, want.content);
		}
		// Then what is left: blocks that came or went, lists that changed shape. One stretch.
		const start = tr.doc.content.findDiffStart(target.content);
		if (start !== null) {
			const ends = tr.doc.content.findDiffEnd(target.content);
			if (ends) {
				let { a: endA, b: endB } = ends;
				// When the change repeats what is next to it, the two ends cross; widen both.
				const overlap = start - Math.min(endA, endB);
				if (overlap > 0) {
					endA += overlap;
					endB += overlap;
				}
				tr.replace(start, endA, target.slice(start, endB));
			}
		}
		if (!tr.docChanged) return;
		view.dispatch(tr.setMeta(REMOTE, true).setMeta('addToHistory', false));
		// Nothing goes back into the store from here: what arrived is not this person's change,
		// and written back it would be sent as theirs a moment later, over whatever happened in
		// between (a block removed meanwhile came back). The editor may now hold what the store
		// does not: the line it shows for a document that is empty for a moment (between the two
		// steps of a restore). That line becomes a record when the person writes in it, like the
		// first line of a new document.
	}

	const onUpdate = ({ transaction }: { transaction: { getMeta: (key: string) => unknown } }) => {
		if (transaction.getMeta(REMOTE)) return;
		pushLocal();
		wrote();
	};
	editor.on('update', onUpdate);
	// Typing, clicking, arrows, and others' changes around it all move the caret.
	editor.on('selectionUpdate', moved);
	editor.on('focus', moved);
	const stop = store.listen((_diff, source) => {
		if (source === 'remote') pullRemote();
	});

	// The editor is made before its view is on the page (EditorContent mounts it).
	const onCompositionEnd = () => {
		if (waiting) queueMicrotask(pullRemote);
	};
	let dom: HTMLElement | null = null;
	const attach = () => {
		const view = viewOf(editor);
		if (!view || dom) return;
		dom = view.dom;
		dom.addEventListener('compositionend', onCompositionEnd);
		// Anything that arrived before the view was there.
		pullRemote();
	};
	const detach = () => {
		dom?.removeEventListener('compositionend', onCompositionEnd);
		dom = null;
	};
	editor.on('mount', attach);
	editor.on('unmount', detach);
	attach();

	return () => {
		clearTimeout(writing);
		on.writing?.(null);
		on.caret?.(null);
		editor.off('update', onUpdate);
		editor.off('selectionUpdate', moved);
		editor.off('focus', moved);
		editor.off('mount', attach);
		editor.off('unmount', detach);
		stop();
		detach();
	};
}

/**
 * The editor's view, or null while it is not on the page. Before it is mounted TipTap hands out
 * a stand-in that only fails when its element is touched, so the element is touched here.
 */
function viewOf(editor: Editor) {
	if (editor.isDestroyed) return null;
	try {
		const view = editor.view;
		return view.dom ? view : null;
	} catch {
		return null;
	}
}
