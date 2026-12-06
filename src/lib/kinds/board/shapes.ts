import {
	box,
	createId,
	GEO_KINDS,
	type AssetRecord,
	type Diff,
	type DrawRecord,
	type Editor,
	type ShapeRecord
} from '@klementine/svelte-draw/core';
import { ArtifactError } from '../../live/error.ts';
import { readRef, type PictureRef } from '../../pictures/ref.ts';
import {
	checkAsset,
	checkShape,
	checkStyle,
	isShapeId,
	PAGE_ID,
	type BoardRecord
} from './format.ts';

/*
 * The shapes an agent reads and writes. The engine's records are exact but wordy; an agent
 * works in this plainer form, and the engine turns it into records, so whatever an agent sends
 * ends up a shape the canvas can draw:
 *
 *   { "type": "rectangle", "x": 0, "y": 0, "w": 200, "h": 120, "text": "Lock flavour", "fill": "tint", "color": "yellow" }
 *   { "type": "arrow", "from": "<shape id>", "to": "<shape id>" }
 *   { "type": "text", "x": 0, "y": -60, "text": "Launch timeline", "size": "l" }
 *   { "type": "picture", "x": 0, "y": 200, "picture": "picture:…", "text": "The counter" }
 *
 * `type` is a closed outline (rectangle, ellipse, diamond, …), `text`, `note` (a sticky note),
 * `line`, `arrow`, `frame` or `picture` (its file was added before, `picture_add`). `x`/`y` are the top-left corner on the page (inside a frame: in the frame, with
 * `parent` its id). A line runs from `x`/`y` to `x2`/`y2`; `from`/`to` attach an end to a shape.
 */

export const SIMPLE_TYPES = [
	...GEO_KINDS,
	'text',
	'note',
	'line',
	'arrow',
	'frame',
	'picture'
] as const;
type SimpleType = (typeof SIMPLE_TYPES)[number];

const STYLE_KEYS = ['color', 'fill', 'size', 'look', 'font', 'align', 'opacity'] as const;
const MAX_TEXT = 20_000;
/** The longest side (page units) a picture gets when no size is given. */
const PICTURE_SIDE = 560;

/** A shape as an agent sees it. `rev` is the board revision it last changed at. */
export type SimpleShape = {
	id: string;
	type: string;
	x: number;
	y: number;
	w?: number;
	h?: number;
	x2?: number;
	y2?: number;
	text?: string;
	picture?: string;
	from?: string;
	to?: string;
	parent?: string;
	rotation?: number;
	locked?: boolean;
	color: string;
	fill?: string;
	size?: string;
	rev?: number;
};

export type BoardOps = { add?: unknown; update?: unknown; remove?: unknown };

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const round = (n: number) => Math.round(n * 100) / 100;

function number(input: Record<string, unknown>, key: string, where: string): number | undefined {
	const v = input[key];
	if (v === undefined) return undefined;
	if (typeof v !== 'number' || !Number.isFinite(v)) {
		throw new ArtifactError('shape_invalid', `${where}: \`${key}\` must be a number.`);
	}
	return v;
}

function length(input: Record<string, unknown>, key: string, where: string): number | undefined {
	const v = number(input, key, where);
	if (v !== undefined && v <= 0) {
		throw new ArtifactError('shape_invalid', `${where}: \`${key}\` must be more than 0.`);
	}
	return v;
}

function text(input: Record<string, unknown>, where: string): string | undefined {
	const v = input.text;
	if (v === undefined) return undefined;
	if (typeof v !== 'string' || v.length > MAX_TEXT) {
		throw new ArtifactError(
			'shape_invalid',
			`${where}: \`text\` must be text of up to ${MAX_TEXT} characters.`
		);
	}
	return v;
}

/** The picture an input names by its reference. */
function picture(input: Record<string, unknown>, where: string): PictureRef | undefined {
	if (input.picture === undefined) return undefined;
	const ref = readRef(input.picture);
	if (!ref) {
		throw new ArtifactError(
			'shape_invalid',
			`${where}: \`picture\` must be a reference as picture_add answers it ("picture:…").`
		);
	}
	return ref;
}

/** What an image on the board shows: the engine's record for it. Answers its id. */
function putAsset(editor: Editor, { ref, w, h }: PictureRef, name: string): string {
	const asset: AssetRecord = {
		id: createId('asset'),
		type: 'asset',
		name,
		mime: '',
		w,
		h,
		src: ref
	};
	editor.store.put([asset]);
	return asset.id;
}

const assetOf = (editor: Editor, shape: ShapeRecord): AssetRecord | undefined => {
	const record = editor.store.get(shape.props.assetId);
	return record?.type === 'asset' ? record : undefined;
};

/** The style keys an input names, checked. */
function styleOf(input: Record<string, unknown>, where: string) {
	const named: Record<string, unknown> = {};
	for (const key of STYLE_KEYS) if (input[key] !== undefined) named[key] = input[key];
	const checked = checkStyle(named, where) as unknown as Record<string, unknown>;
	const style: Record<string, unknown> = {};
	for (const key of Object.keys(named)) style[key] = checked[key];
	return style;
}

/** The shape an end attaches to, which must be on the board (and is not a line itself). */
function tie(editor: Editor, input: Record<string, unknown>, key: 'from' | 'to', where: string) {
	const v = input[key];
	if (v === undefined) return undefined;
	if (v === null) return null;
	const target = typeof v === 'string' ? editor.getShape(v) : undefined;
	if (!target)
		throw new ArtifactError('shape_not_found', `${where}: \`${key}\` names no shape on the board.`);
	if (target.kind === 'line') {
		throw new ArtifactError('shape_invalid', `${where}: \`${key}\` cannot be a line.`);
	}
	return target;
}

/** The parent an input names: the page when left out, else a frame on the board. */
function parentOf(
	editor: Editor,
	input: Record<string, unknown>,
	where: string
): string | undefined {
	const v = input.parent;
	if (v === undefined) return undefined;
	if (v === null) return editor.pageId.peek();
	const parent = typeof v === 'string' ? editor.getShape(v) : undefined;
	if (!parent)
		throw new ArtifactError('shape_not_found', `${where}: \`parent\` names no shape on the board.`);
	if (parent.kind !== 'frame') {
		throw new ArtifactError('shape_invalid', `${where}: \`parent\` must be a frame.`);
	}
	return parent.id;
}

/** The middle of a shape, in the space of `parentId`'s children. */
function middleIn(editor: Editor, target: ShapeRecord, parentId: string) {
	const page = box.center(editor.getShapePageBounds(target));
	const parent = editor.getShape(parentId);
	// A point in a parent's space is that parent's own-space point.
	return parent ? editor.pageToShape(parent, page) : page;
}

function addOne(editor: Editor, input: unknown, n: number): string {
	const where = `add[${n}]`;
	if (!isObject(input)) throw new ArtifactError('shape_invalid', `${where} must be an object.`);
	const type = input.type as SimpleType;
	if (!SIMPLE_TYPES.includes(type)) {
		throw new ArtifactError(
			'shape_invalid',
			`${where}: \`type\` must be one of ${SIMPLE_TYPES.join(', ')}.`
		);
	}
	if (input.id !== undefined) {
		if (!isShapeId(input.id)) {
			throw new ArtifactError(
				'shape_invalid',
				`${where}: \`id\` must be 1 to 120 letters, digits or _ . : -`
			);
		}
		if (editor.store.has(input.id)) {
			throw new ArtifactError(
				'shape_invalid',
				`${where}: a shape with id ${input.id} is already on the board.`
			);
		}
	}
	const id = input.id as string | undefined;
	const parentId = parentOf(editor, input, where);
	const style = styleOf(input, where);
	const words = text(input, where);
	const rotation = number(input, 'rotation', where);
	const base = { id, parentId, style, rotation };

	if (type === 'line' || type === 'arrow') {
		const from = tie(editor, input, 'from', where);
		const to = tie(editor, input, 'to', where);
		const space = parentId ?? editor.pageId.peek();
		const start = from ? middleIn(editor, from, space) : undefined;
		const end = to ? middleIn(editor, to, space) : undefined;
		const x = number(input, 'x', where) ?? start?.x;
		const y = number(input, 'y', where) ?? start?.y;
		const x2 = number(input, 'x2', where) ?? end?.x;
		const y2 = number(input, 'y2', where) ?? end?.y;
		if (x === undefined || y === undefined || x2 === undefined || y2 === undefined) {
			throw new ArtifactError(
				'shape_invalid',
				`${where}: a ${type} needs a start (\`x\`, \`y\` or \`from\`) and an end (\`x2\`, \`y2\` or \`to\`).`
			);
		}
		return editor.createShape({
			...base,
			kind: 'line',
			x,
			y,
			props: {
				dx: x2 - x,
				dy: y2 - y,
				arrow: type === 'arrow',
				start: from?.id ?? null,
				end: to?.id ?? null,
				...(words !== undefined ? { text: words } : {})
			}
		}).id;
	}

	const x = number(input, 'x', where);
	const y = number(input, 'y', where);
	if (x === undefined || y === undefined) {
		throw new ArtifactError('shape_invalid', `${where}: \`x\` and \`y\` are needed.`);
	}
	const w = length(input, 'w', where);
	const h = length(input, 'h', where);
	const size = { ...(w !== undefined ? { w } : {}), ...(h !== undefined ? { h } : {}) };

	if (type === 'text') {
		if (!words) throw new ArtifactError('shape_invalid', `${where}: a text needs \`text\`.`);
		return editor.createShape({ ...base, kind: 'text', x, y, props: { text: words } }).id;
	}
	if (type === 'note') {
		return editor.createShape({
			...base,
			kind: 'note',
			x,
			y,
			props: { ...size, ...(words !== undefined ? { text: words } : {}) }
		}).id;
	}
	if (type === 'picture') {
		const own = picture(input, where);
		if (!own) throw new ArtifactError('shape_invalid', `${where}: a picture needs \`picture\`.`);
		const scale = Math.min(1, PICTURE_SIDE / Math.max(own.w, own.h));
		// One side given, the other follows.
		const both = {
			w: w ?? (h === undefined ? own.w * scale : (h * own.w) / own.h),
			h: h ?? (w === undefined ? own.h * scale : (w * own.h) / own.w)
		};
		const assetId = putAsset(editor, own, words ?? '');
		return editor.createShape({ ...base, kind: 'image', x, y, props: { assetId, ...both } }).id;
	}
	if (type === 'frame') {
		return editor.createShape({
			...base,
			kind: 'frame',
			x,
			y,
			props: { ...size, ...(words !== undefined ? { name: words } : {}) }
		}).id;
	}
	return editor.createShape({
		...base,
		kind: 'geo',
		x,
		y,
		props: { geo: type, ...size, ...(words !== undefined ? { text: words } : {}) }
	}).id;
}

function updateOne(editor: Editor, input: unknown, n: number) {
	const where = `update[${n}]`;
	if (!isObject(input)) throw new ArtifactError('shape_invalid', `${where} must be an object.`);
	const shape = typeof input.id === 'string' ? editor.getShape(input.id) : undefined;
	if (!shape) {
		throw new ArtifactError(
			'shape_not_found',
			`${where}: no shape ${String(input.id)} on the board.`
		);
	}
	const props: Record<string, unknown> = {};
	const words = text(input, where);
	const isLine = shape.kind === 'line';

	if (input.type !== undefined) {
		const type = input.type as SimpleType;
		const fits =
			(shape.kind === 'geo' && (GEO_KINDS as readonly string[]).includes(type)) ||
			(isLine && (type === 'line' || type === 'arrow'));
		if (!fits) {
			throw new ArtifactError(
				'shape_invalid',
				`${where}: a ${shape.kind} cannot become "${String(type)}".`
			);
		}
		if (isLine) props.arrow = type === 'arrow';
		else props.geo = type;
	}

	const x = number(input, 'x', where);
	const y = number(input, 'y', where);
	if (isLine) {
		const from = tie(editor, input, 'from', where);
		const to = tie(editor, input, 'to', where);
		if (from !== undefined) props.start = from?.id ?? null;
		if (to !== undefined) props.end = to?.id ?? null;
		// The end is kept as an offset from the start: moving the start alone keeps the end put.
		const x2 = number(input, 'x2', where) ?? shape.x + shape.props.dx;
		const y2 = number(input, 'y2', where) ?? shape.y + shape.props.dy;
		props.dx = x2 - (x ?? shape.x);
		props.dy = y2 - (y ?? shape.y);
		if (words !== undefined) props.text = words;
	} else {
		for (const key of ['x2', 'y2', 'from', 'to']) {
			if (input[key] !== undefined) {
				throw new ArtifactError('shape_invalid', `${where}: only a line has \`${key}\`.`);
			}
		}
		const w = length(input, 'w', where);
		const h = length(input, 'h', where);
		if (w !== undefined || h !== undefined) {
			if (!('w' in shape.props) || shape.kind === 'draw' || shape.kind === 'group') {
				throw new ArtifactError(
					'shape_invalid',
					`${where}: a ${shape.kind} has no \`w\` and \`h\` to set.`
				);
			}
			if (w !== undefined) props.w = w;
			if (h !== undefined) props.h = h;
			// A text whose width was set no longer follows its words.
			if (shape.kind === 'text') props.auto = false;
		}
		if (words !== undefined) {
			if (shape.kind === 'frame') props.name = words;
			else if (['geo', 'text', 'note'].includes(shape.kind)) props.text = words;
			else if (shape.kind !== 'image')
				throw new ArtifactError('shape_invalid', `${where}: a ${shape.kind} has no text.`);
			if (shape.kind === 'text' && !words) {
				throw new ArtifactError(
					'shape_invalid',
					`${where}: a text needs words; remove it instead.`
				);
			}
		}
	}

	// What an image shows and what it is called are another record of the engine's.
	const other = picture(input, where);
	if (other && shape.kind !== 'image') {
		throw new ArtifactError('shape_invalid', `${where}: a ${shape.kind} shows no picture.`);
	}
	if (shape.kind === 'image' && (other || words !== undefined)) {
		const now = assetOf(editor, shape);
		const shown = other ?? readRef(now?.src);
		if (shown) props.assetId = putAsset(editor, shown, words ?? now?.name ?? '');
	}

	const rotation = number(input, 'rotation', where);
	if (input.locked !== undefined && typeof input.locked !== 'boolean') {
		throw new ArtifactError('shape_invalid', `${where}: \`locked\` must be true or false.`);
	}
	const parentId = parentOf(editor, input, where);
	if (parentId === shape.id)
		throw new ArtifactError('shape_invalid', `${where}: a shape cannot hold itself.`);
	const style = styleOf(input, where);
	editor.updateShape(shape.id, {
		...(x !== undefined ? { x } : {}),
		...(y !== undefined ? { y } : {}),
		...(rotation !== undefined ? { rotation } : {}),
		...(input.locked !== undefined ? { locked: input.locked as boolean } : {}),
		...(parentId !== undefined ? { parentId } : {}),
		...(Object.keys(props).length > 0 ? { props } : {}),
		...(Object.keys(style).length > 0 ? { style } : {})
	});
}

function list(value: unknown, name: string): unknown[] {
	if (value === undefined) return [];
	if (!Array.isArray(value))
		throw new ArtifactError('shape_invalid', `\`${name}\` must be a list.`);
	return value;
}

/**
 * Carries out an agent's edit on the editor, in the order remove, add, update (so a new arrow
 * can attach to a shape added in the same call, and an update can move it). Returns what
 * changed, as records to write and ids to remove, plus the ids of the shapes added, in order.
 * Nothing is half done: the first thing that is wrong throws, and the caller drops the editor.
 */
export function applyOps(
	editor: Editor,
	ops: BoardOps
): { put: BoardRecord[]; remove: string[]; added: string[] } {
	const remove = list(ops.remove, 'remove');
	const add = list(ops.add, 'add');
	const update = list(ops.update, 'update');
	const changes: Diff<DrawRecord> = { added: {}, updated: {}, removed: {} };
	const stop = editor.store.listen((diff) => {
		for (const [id, r] of Object.entries(diff.removed)) {
			if (changes.added[id]) delete changes.added[id];
			else {
				delete changes.updated[id];
				changes.removed[id] = r;
			}
		}
		for (const [id, r] of Object.entries(diff.added)) {
			delete changes.removed[id];
			changes.added[id] = r;
		}
		for (const [id, [from, to]] of Object.entries(diff.updated)) {
			if (changes.added[id]) changes.added[id] = to;
			else changes.updated[id] = [changes.updated[id]?.[0] ?? from, to];
		}
	});
	const added: string[] = [];
	try {
		remove.forEach((id, n) => {
			if (typeof id !== 'string' || !editor.getShape(id)) {
				throw new ArtifactError(
					'shape_not_found',
					`remove[${n}]: no shape ${String(id)} on the board.`
				);
			}
		});
		editor.deleteShapes(remove as string[]);
		add.forEach((input, n) => added.push(addOne(editor, input, n)));
		update.forEach((input, n) => updateOne(editor, input, n));
	} finally {
		stop();
	}
	const put = [
		...Object.values(changes.added),
		...Object.values(changes.updated).map(([, to]) => to)
	]
		// The engine built these, and the check is the one every stored record passes.
		.flatMap((r): BoardRecord[] =>
			r.type === 'shape' ? [checkShape(editor, r)] : r.type === 'asset' ? [checkAsset(r)] : []
		);
	return { put, remove: Object.keys(changes.removed), added };
}

/** The board's shapes as an agent reads them, bottom to top. */
export function describeShapes(editor: Editor, revs?: ReadonlyMap<string, number>): SimpleShape[] {
	return editor.getShapes().map((shape) => {
		const out: SimpleShape = {
			id: shape.id,
			type: shape.kind,
			x: round(shape.x),
			y: round(shape.y),
			color: shape.style.color
		};
		const bounds = editor.hasUtil(shape.kind) ? editor.util(shape.kind).bounds(shape) : undefined;
		if (shape.kind === 'geo') {
			out.type = shape.props.geo;
			out.fill = shape.style.fill;
			if (shape.props.text) out.text = shape.props.text;
		} else if (shape.kind === 'text') {
			out.text = shape.props.text;
			out.size = shape.style.size;
		} else if (shape.kind === 'note') {
			if (shape.props.text) out.text = shape.props.text;
		} else if (shape.kind === 'image') {
			out.type = 'picture';
			const asset = assetOf(editor, shape);
			if (asset) out.picture = asset.src;
			if (asset?.name) out.text = asset.name;
		} else if (shape.kind === 'frame') {
			out.text = shape.props.name;
		} else if (shape.kind === 'draw') {
			out.type = 'freehand';
		}
		if (shape.kind === 'line') {
			out.type = shape.props.arrow ? 'arrow' : 'line';
			out.x2 = round(shape.x + shape.props.dx);
			out.y2 = round(shape.y + shape.props.dy);
			if (shape.props.start) out.from = shape.props.start;
			if (shape.props.end) out.to = shape.props.end;
			if (shape.props.text) out.text = shape.props.text;
		} else if (bounds && !(shape.kind === 'text' && shape.props.auto)) {
			// A text that follows its words has no size of its own: a screen measures it.
			out.w = round(bounds.w);
			out.h = round(bounds.h);
		}
		if (shape.parentId !== PAGE_ID) out.parent = shape.parentId;
		if (shape.rotation) out.rotation = round(shape.rotation);
		if (shape.locked) out.locked = true;
		const rev = revs?.get(shape.id);
		if (rev !== undefined) out.rev = rev;
		return out;
	});
}
