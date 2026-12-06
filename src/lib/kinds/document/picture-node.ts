import { Node, type Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { isPicture, picturesOf } from '../../pictures/files.ts';
import { readRef } from '../../pictures/ref.ts';
import type { PictureSrc } from '../../pictures/src.ts';
import { PICTURE } from './prose.ts';

/*
 * A picture in the paper: a block of its own, the picture with its caption under it. The caption
 * is the block's text, so typing, notes, carets and undo work in it as in any paragraph; it is
 * also what is read out in the picture's place.
 *
 * A file that is pasted, dropped or chosen is kept first (`add`), then its block goes in where
 * it was put. Meanwhile its place shows the file itself, pale, on this screen only.
 */

export type PictureWords = {
	/** In an empty caption. */
	caption: string;
	/** The key on a picture that takes it out. */
	remove: string;
	/** In a picture's place when its file is not there. */
	missing: string;
};

export type PictureOptions = {
	src: PictureSrc;
	words: PictureWords;
	/** Keeps a file and answers its reference. Left out: pictures are only shown. */
	add?: (file: File) => Promise<string>;
	/** A file was not kept. */
	failed?: (error: unknown) => void;
};

type Waiting = { id: number; url: string };
const waiting = new PluginKey<DecorationSet>('tilesPictures');
type Step = { put: Waiting & { pos: number } } | { take: number };

/** Where a block goes that is put at `pos`: after the outermost block there, or in its place when empty. */
function placeFor(doc: ProseMirrorNode, pos: number): { from: number; to: number } {
	const $pos = doc.resolve(Math.min(pos, doc.content.size));
	if ($pos.depth === 0) return { from: $pos.pos, to: $pos.pos };
	const block = $pos.node(1);
	const empty = block.type.name === 'paragraph' && block.content.size === 0;
	return { from: empty ? $pos.before(1) : $pos.after(1), to: $pos.after(1) };
}

let count = 0;

/** Keeps files and puts each in as a block, at `pos` (where the selection is, when left out). */
export async function putPictures(
	view: EditorView,
	files: File[],
	options: PictureOptions,
	pos = view.state.selection.to
) {
	const { add, failed } = options;
	if (!add) return;
	await Promise.all(
		files.filter(isPicture).map(async (file) => {
			const id = ++count;
			const url = URL.createObjectURL(file);
			const step = (meta: Step) =>
				view.state.tr.setMeta(waiting, meta).setMeta('addToHistory', false);
			view.dispatch(step({ put: { id, url, pos } }));
			try {
				const ref = await add(file);
				if (view.isDestroyed) return;
				const at = waiting
					.getState(view.state)
					?.find(undefined, undefined, (d) => d.id === id)[0]?.from;
				const tr = step({ take: id });
				// The block it stood in is gone meanwhile: so is the picture's place.
				if (at !== undefined) {
					const { from, to } = placeFor(tr.doc, at);
					tr.setMeta('addToHistory', true);
					tr.replaceWith(from, to, view.state.schema.nodes.picture.create({ [PICTURE]: ref }));
					// There is always a line to go on writing in.
					const end = tr.mapping.map(to);
					if (end === tr.doc.content.size)
						tr.insert(end, view.state.schema.nodes.paragraph.create());
				}
				view.dispatch(tr);
			} catch (error) {
				if (!view.isDestroyed) view.dispatch(step({ take: id }));
				failed?.(error);
			} finally {
				URL.revokeObjectURL(url);
			}
		})
	);
}

function waitingElement({ url }: Waiting) {
	const figure = document.createElement('figure');
	figure.className = 'picture';
	figure.dataset.waiting = '';
	figure.contentEditable = 'false';
	figure.setAttribute('aria-hidden', 'true');
	const img = document.createElement('img');
	img.src = url;
	img.alt = '';
	figure.append(img);
	return figure;
}

const SVG = 'http://www.w3.org/2000/svg';
function cross() {
	const svg = document.createElementNS(SVG, 'svg');
	svg.setAttribute('viewBox', '0 0 16 16');
	svg.setAttribute('aria-hidden', 'true');
	const path = document.createElementNS(SVG, 'path');
	path.setAttribute('d', 'M4 4l8 8M12 4l-8 8');
	svg.append(path);
	return svg;
}

/** The picture with its caption on the page; the caption is the node's own text. */
function pictureView(
	first: ProseMirrorNode,
	view: EditorView,
	getPos: () => number | undefined,
	{ src, words }: PictureOptions
) {
	const dom = document.createElement('figure');
	dom.className = 'picture';
	const frame = document.createElement('div');
	frame.className = 'picture-frame';
	frame.contentEditable = 'false';
	const img = document.createElement('img');
	img.draggable = false;
	img.decoding = 'async';
	const contentDOM = document.createElement('figcaption');
	contentDOM.dataset.placeholder = words.caption;
	frame.append(img);
	if (view.editable) {
		const remove = document.createElement('button');
		remove.type = 'button';
		remove.className = 'picture-remove';
		remove.title = words.remove;
		remove.setAttribute('aria-label', words.remove);
		remove.append(cross());
		remove.addEventListener('click', () => {
			const pos = getPos();
			const node = pos === undefined ? null : view.state.doc.nodeAt(pos);
			if (pos === undefined || !node) return;
			view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize));
			view.focus();
		});
		frame.append(remove);
	}
	dom.append(frame, contentDOM);
	img.addEventListener('error', () => {
		frame.dataset.missing = words.missing;
	});

	let shown: unknown;
	const show = (node: ProseMirrorNode) => {
		contentDOM.toggleAttribute('data-empty', node.content.size === 0);
		img.alt = node.textContent;
		if (shown === node.attrs[PICTURE]) return;
		shown = node.attrs[PICTURE];
		const picture = readRef(shown);
		const address = picture && src(picture.ref);
		delete frame.dataset.missing;
		if (!picture || !address) {
			img.removeAttribute('src');
			frame.dataset.missing = words.missing;
			return;
		}
		// Its size is known before it arrives: the lines below do not jump.
		img.width = picture.w;
		img.height = picture.h;
		img.src = address;
	};
	show(first);
	return {
		dom,
		contentDOM,
		update(node: ProseMirrorNode) {
			if (node.type !== first.type) return false;
			show(node);
			return true;
		},
		selectNode: () => dom.classList.add('ProseMirror-selectednode'),
		deselectNode: () => dom.classList.remove('ProseMirror-selectednode'),
		ignoreMutation: (mutation: { type: string; target: globalThis.Node }) =>
			mutation.type !== 'selection' && !contentDOM.contains(mutation.target)
	};
}

/** The caret is in a picture's caption: where the block is. */
function captionAt(editor: Editor) {
	const { $from, empty } = editor.state.selection;
	return $from.parent.type.name === 'picture'
		? { pos: $from.before(), node: $from.parent, start: empty && $from.parentOffset === 0 }
		: null;
}

/** The picture block, for an editor that shows or writes a document. */
export const pictureNode = (options: PictureOptions) =>
	Node.create({
		name: 'picture',
		group: 'block',
		content: 'text*',
		marks: '',
		isolating: true,
		defining: true,
		addAttributes: () => ({
			[PICTURE]: {
				default: null,
				parseHTML: (el: HTMLElement) => readRef(el.getAttribute('data-picture'))?.ref ?? null,
				renderHTML: (attrs: Record<string, unknown>) => ({ 'data-picture': attrs[PICTURE] })
			}
		}),
		parseHTML: () => [
			{
				tag: 'figure[data-picture]',
				contentElement: 'figcaption',
				getAttrs: (el) => (readRef(el.getAttribute('data-picture')) ? null : false)
			}
		],
		renderHTML: ({ HTMLAttributes }) => ['figure', HTMLAttributes, ['figcaption', 0]],
		addNodeView:
			() =>
			({ node, view, getPos }) =>
				pictureView(node, view, getPos, options),
		addKeyboardShortcuts() {
			return {
				// A caption is one line: Enter goes on writing under the picture.
				Enter: ({ editor }) => {
					const caption = captionAt(editor);
					if (!caption) return false;
					const after = caption.pos + caption.node.nodeSize;
					const next = editor.state.doc.nodeAt(after);
					const tr = editor.state.tr;
					if (!(next?.type.name === 'paragraph' && next.content.size === 0)) {
						tr.insert(after, editor.schema.nodes.paragraph.create());
					}
					editor.view.dispatch(
						tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView()
					);
					return true;
				},
				// At a caption's start: an empty one takes its picture along, another picks it first.
				Backspace: ({ editor }) => {
					const caption = captionAt(editor);
					if (!caption?.start) return false;
					const { pos, node } = caption;
					const tr = editor.state.tr;
					if (node.content.size > 0) tr.setSelection(NodeSelection.create(tr.doc, pos));
					else tr.delete(pos, pos + node.nodeSize);
					editor.view.dispatch(tr);
					return true;
				}
			};
		},
		addProseMirrorPlugins() {
			return [
				new Plugin<DecorationSet>({
					key: waiting,
					state: {
						init: () => DecorationSet.empty,
						apply(tr, set) {
							const meta = tr.getMeta(waiting) as Step | undefined;
							const now = set.map(tr.mapping, tr.doc);
							if (meta && 'take' in meta) {
								return now.remove(now.find(undefined, undefined, (d) => d.id === meta.take));
							}
							if (!meta) return now;
							const { id, url, pos } = meta.put;
							const at = placeFor(tr.doc, pos).to;
							return now.add(tr.doc, [
								Decoration.widget(at, () => waitingElement({ id, url }), { id, side: -1 })
							]);
						}
					},
					props: {
						decorations: (state) => waiting.getState(state),
						handlePaste(view, event) {
							const files = options.add ? picturesOf(event.clipboardData) : [];
							if (files.length === 0) return false;
							void putPictures(view, files, options);
							return true;
						},
						handleDrop(view, event, _slice, moved) {
							const files = options.add && !moved ? picturesOf(event.dataTransfer) : [];
							if (files.length === 0) return false;
							event.preventDefault();
							const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
							void putPictures(view, files, options, at?.pos);
							return true;
						}
					}
				})
			];
		}
	});
