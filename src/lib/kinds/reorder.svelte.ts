import { byOrder, moveTo } from './keys.js';

/*
 * Dragging the records of one list into a new order: a deck's slides in their strip, a
 * dashboard's cards. The pointer's shortcut for „Move earlier“ and „Move later“, which stay the
 * visible way (and the keyboard's, and a phone's: a touch screen starts no drag).
 *
 * The browser's own drag and drop carries it. While one is dragged, the record under the
 * pointer says on which side the dragged one would land (`over`), and a drop there asks the
 * view for the move: the records to write, the dragged one with an order key between its new
 * neighbours (and any neighbour that had to make room, `makeRoom` in keys.ts).
 */

export type DropSide = 'before' | 'after';

export type Reorder = {
	/** The id being dragged, while it is. */
	readonly dragging: string | null;
	/** Where it would land: beside which record, on which side. */
	readonly over: { id: string; side: DropSide } | null;
	/** Put these on what is dragged (`handle`: what the pointer takes, the whole thing by default). */
	source(id: string): {
		draggable: true;
		ondragstart: (event: DragEvent) => void;
		ondragend: () => void;
	};
	/** Put these on each record's element, which is where a drop lands. */
	target(id: string): {
		ondragover: (event: DragEvent) => void;
		ondragleave: (event: DragEvent) => void;
		ondrop: (event: DragEvent) => void;
	};
};

/**
 * @param o.type   a name of its own for what is dragged („slide“), so a drop elsewhere ignores it
 * @param o.axis   along which the list runs where the pointer is: 'y' for a column, 'x' for a row
 * @param o.image  the element shown under the pointer for a record (default: what is dragged)
 * @param o.onmove called on a drop with the records to write for the move
 */
export function useReorder<R extends { id: string; order: string }>(o: {
	type: string;
	records: () => readonly R[];
	axis: () => 'x' | 'y';
	image?: (id: string) => Element | null | undefined;
	onmove: (records: R[]) => void;
}): Reorder {
	const mime = `application/x-tiles-${o.type}`;
	let dragging = $state<string | null>(null);
	let over = $state<{ id: string; side: DropSide } | null>(null);

	const carries = (event: DragEvent) => event.dataTransfer?.types.includes(mime) ?? false;

	function side(event: DragEvent): DropSide {
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const along =
			o.axis() === 'x'
				? (event.clientX - box.left) / box.width
				: (event.clientY - box.top) / box.height;
		return along < 0.5 ? 'before' : 'after';
	}

	/** What to write so `id` stands on that side of `target`; nothing when it stands there already. */
	function place(id: string, target: string, where: DropSide): R[] {
		const all = [...o.records()].sort(byOrder);
		const at = all.filter((record) => record.id !== id).findIndex((record) => record.id === target);
		return at < 0 ? [] : moveTo(all, id, where === 'before' ? at : at + 1);
	}

	return {
		get dragging() {
			return dragging;
		},
		get over() {
			return over;
		},
		source: (id) => ({
			draggable: true,
			ondragstart: (event) => {
				if (!event.dataTransfer) return;
				event.dataTransfer.setData(mime, id);
				event.dataTransfer.effectAllowed = 'move';
				const image = o.image?.(id);
				if (image) event.dataTransfer.setDragImage(image, 16, 16);
				dragging = id;
			},
			ondragend: () => {
				dragging = null;
				over = null;
			}
		}),
		target: (id) => ({
			ondragover: (event) => {
				if (!carries(event) || dragging === null) return;
				event.preventDefault();
				if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
				over = dragging === id ? null : { id, side: side(event) };
			},
			ondragleave: (event) => {
				const to = event.relatedTarget as Node | null;
				if (over?.id === id && (!to || !(event.currentTarget as HTMLElement).contains(to))) {
					over = null;
				}
			},
			ondrop: (event) => {
				const moved = event.dataTransfer?.getData(mime);
				const where = side(event);
				dragging = null;
				over = null;
				if (!moved || moved === id) return;
				event.preventDefault();
				const records = place(moved, id, where);
				if (records.length > 0) o.onmove(records);
			}
		})
	};
}
