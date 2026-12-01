/*
 * Dragging a tab to another place in its row, as plain numbers: where the tabs stand, where
 * the pointer is, and from that how far the dragged tab is from its place, which of the
 * others step aside, and the place it takes when it is let go. No DOM and no framework: the
 * caller measures its tabs, feeds the pointer in, and draws what comes out.
 *
 * All positions run along the row in its own content's coordinates: a row that scrolls adds
 * how far it is scrolled to where the pointer is on the screen.
 *
 *   let drag = pressed('b', pointer, boxes);       // pointer down on a tab
 *   drag = dragged(drag, pointer);                 // every pointer move
 *   if (drag.moving) draw(drag.offset, aside(drag));
 *   if (drag.moving) list = moved(list, drag.id, drag.index);   // pointer up
 */

/** A tab as the row has laid it out: where it starts along the row, and how long it is. */
export type Box = { id: string; start: number; size: number };

export type Drag = {
	/** The tab that is dragged. */
	id: string;
	/** Where the pointer went down. */
	from: number;
	/** The row as it stood when the pointer went down, in its order. */
	boxes: Box[];
	/** The room between two tabs. */
	gap: number;
	/** The pointer has left the spot it went down on: a drag, no longer a press. */
	moving: boolean;
	/** How far the dragged tab is from its place. It never leaves the row. */
	offset: number;
	/** The place it takes when let go now, counted in the row without it (what `moved` takes). */
	index: number;
};

/** How far the pointer may move before a press becomes a drag. */
export const SLOP = 5;

/** The pointer went down on a tab. Nothing moves yet. */
export function pressed(id: string, at: number, boxes: Box[]): Drag {
	const own = boxes.findIndex((box) => box.id === id);
	const next = boxes[1];
	return {
		id,
		from: at,
		boxes,
		gap: next ? Math.max(0, next.start - (boxes[0].start + boxes[0].size)) : 0,
		moving: false,
		offset: 0,
		index: Math.max(0, own)
	};
}

/** The pointer is at `at` now. */
export function dragged(drag: Drag, at: number): Drag {
	const own = drag.boxes.find((box) => box.id === drag.id);
	if (!own) return drag;
	const moving = drag.moving || Math.abs(at - drag.from) > SLOP;
	if (!moving) return drag;
	const first = drag.boxes[0];
	const last = drag.boxes[drag.boxes.length - 1];
	// The dragged tab follows the pointer, between the row's two ends.
	const offset = Math.max(
		first.start - own.start,
		Math.min(last.start + last.size - (own.start + own.size), at - drag.from)
	);
	// Its place among the others: before it stand those that were before it and have not
	// stepped aside, and those that were behind it and have.
	const index = drag.boxes.filter(
		(box) => box.id !== drag.id && box.start < own.start !== covered(own, box, offset)
	).length;
	return { ...drag, moving, offset, index };
}

/** How far each of the other tabs stands aside for the dragged one: by its length and a gap. */
export function aside(drag: Drag): Record<string, number> {
	const own = drag.boxes.find((box) => box.id === drag.id);
	const out: Record<string, number> = {};
	if (!own || !drag.moving) return out;
	const step = own.size + drag.gap;
	for (const box of drag.boxes) {
		if (box.id === drag.id || !covered(own, box, drag.offset)) continue;
		out[box.id] = box.start < own.start ? step : -step;
	}
	return out;
}

/**
 * A row that scrolls: how far to scroll it for this frame while the pointer holds a tab near
 * one of its ends (negative towards the start), so a tab can be carried past what is shown.
 */
export function nudge(pointer: number, start: number, end: number, edge = 36, most = 14): number {
	if (pointer < start + edge)
		return -Math.ceil(most * Math.min(1, (start + edge - pointer) / edge));
	if (pointer > end - edge) return Math.ceil(most * Math.min(1, (pointer - (end - edge)) / edge));
	return 0;
}

// A tab steps aside once the dragged one covers more than half of it: its middle is passed
// by the dragged tab's leading edge.
function covered(own: Box, box: Box, offset: number): boolean {
	const middle = box.start + box.size / 2;
	return box.start < own.start
		? own.start + offset < middle
		: own.start + own.size + offset > middle;
}
