import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

/*
 * Between a block's plain text (where notes and carets keep their place: `Block.text`, a line
 * break as '\n') and the editor's positions in that block. A textblock's content counts its
 * text node by node; a line break is one node and one character.
 */

/** How many characters of the block's plain text an inline node stands for. */
const textLength = (node: ProseMirrorNode) =>
	node.isText ? node.text!.length : node.type.name === 'hardBreak' ? 1 : node.textContent.length;

/** The editor position of a plain-text offset in the textblock that starts at `start`. */
export function textPos(block: ProseMirrorNode, start: number, offset: number): number {
	let rest = offset;
	let pos = start + 1;
	for (let i = 0; i < block.childCount; i++) {
		const child = block.child(i);
		const length = textLength(child);
		if (child.isText ? rest <= length : rest < length) return pos + (child.isText ? rest : 0);
		rest -= length;
		pos += child.nodeSize;
	}
	return pos;
}

/** The plain-text offset of an editor position in the textblock that starts at `start`. */
export function textOffset(block: ProseMirrorNode, start: number, pos: number): number {
	let offset = 0;
	let at = start + 1;
	for (let i = 0; i < block.childCount && at < pos; i++) {
		const child = block.child(i);
		if (child.isText && pos < at + child.nodeSize) return offset + (pos - at);
		offset += textLength(child);
		at += child.nodeSize;
	}
	return offset;
}
