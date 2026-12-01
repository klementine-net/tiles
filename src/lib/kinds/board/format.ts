import {
	ALIGNS,
	COLORS,
	corePlugins,
	DEFAULT_STYLE,
	Editor,
	FILLS,
	FONTS,
	GEO_KINDS,
	indexBetween,
	LOOKS,
	SCHEMA_VERSION,
	SIZES,
	Store,
	type DrawRecord,
	type PageRecord,
	type ShapeRecord,
	type ShapeStyle
} from '@klementine/svelte-draw/core';
import { ArtifactError } from '../../live/error.ts';
import { pickPlugins } from './plugins.ts';

/*
 * A board as a file, and the check every shape passes before it is kept.
 *
 * The file is plain JSON, made to be read without this app. It is the whiteboard engine's own
 * document file (@klementine/svelte-draw: `version` + `records`) with two fields in front that
 * say what it is, so the engine opens a board file and a board takes an engine file:
 *
 *   {
 *     "format": "tiles-board",
 *     "title": "Launch timeline",
 *     "version": 1,
 *     "records": [
 *       { "id": "page:main", "type": "page", "name": "Page 1", "index": "a0" },
 *       { "id": "…", "type": "shape", "kind": "geo", "parentId": "page:main", "index": "a1",
 *         "x": 0, "y": 0, "style": { … }, "props": { … } },
 *       …
 *     ]
 *   }
 *
 * `version` is the engine's record version (its SCHEMA_VERSION). `records` are the engine's
 * records (records.ts): the one page, then the shapes in no particular order. `index` is the
 * stacking order among siblings, `parentId` the page or the frame or group a shape sits in.
 * A board has one page and no pictures yet; a file with more is refused, not cut down.
 * Downloading a board and pushing the file back gives the same board.
 */

export const BOARD_FORMAT = 'tiles-board';
/** The one page every board has (the engine's default). */
export const PAGE_ID = 'page:main';

export type BoardFile = {
	format: typeof BOARD_FORMAT;
	title: string;
	/** The engine's record version the file was written with. */
	version: number;
	records: (PageRecord | ShapeRecord)[];
};

/** An editor with no screen, on the board's shapes: the server works on a board through this. */
export function boardEditor(shapes: ShapeRecord[] = []): Editor {
	return new Editor({ plugins: pickPlugins(corePlugins), store: new Store<DrawRecord>(shapes) });
}

const ID = /^[A-Za-z0-9_.:-]{1,120}$/;
const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** True for an id a shape may have. */
export function isShapeId(v: unknown): v is string {
	return typeof v === 'string' && ID.test(v);
}

/** The values a style key takes, for the keys with a fixed list (the engine's own lists). */
const STYLE_VALUES: Record<string, readonly string[]> = {
	color: COLORS,
	fill: FILLS,
	size: SIZES,
	look: LOOKS,
	font: FONTS,
	align: ALIGNS
};

/**
 * A style with every key in range; what is left out takes the default. The keys are the
 * engine's (its DEFAULT_STYLE): one it adds later is taken as it is, as long as it is the same
 * kind of value as its default, so a newer engine's shapes are not refused here.
 */
export function checkStyle(value: unknown, where: string): ShapeStyle {
	if (value === undefined) return { ...DEFAULT_STYLE };
	if (!isObject(value))
		throw new ArtifactError('shape_invalid', `${where}: \`style\` must be an object.`);
	const defaults = DEFAULT_STYLE as unknown as Record<string, unknown>;
	const style: Record<string, unknown> = { ...defaults };
	for (const [key, v] of Object.entries(value)) {
		if (!(key in defaults)) {
			throw new ArtifactError('shape_invalid', `${where}: unknown style \`${key}\`.`);
		}
		const allowed = STYLE_VALUES[key];
		if (key === 'opacity') {
			if (!isNumber(v) || v < 0 || v > 1) {
				throw new ArtifactError('shape_invalid', `${where}: \`opacity\` must be between 0 and 1.`);
			}
		} else if (allowed) {
			if (typeof v !== 'string' || !allowed.includes(v)) {
				throw new ArtifactError(
					'shape_invalid',
					`${where}: \`${key}\` must be one of ${allowed.join(', ')}.`
				);
			}
		} else if (typeof v !== typeof defaults[key] || (typeof v === 'string' && v.length > 40)) {
			throw new ArtifactError('shape_invalid', `${where}: \`${key}\` is not a valid value.`);
		}
		style[key] = v;
	}
	return style as unknown as ShapeStyle;
}

/** The props that are lengths or places, by kind: each must be a real number. */
const NUMBER_PROPS: Record<string, readonly string[]> = {
	geo: ['w', 'h'],
	frame: ['w', 'h'],
	text: ['w', 'h'],
	note: ['w', 'h'],
	line: ['dx', 'dy']
};

/**
 * One shape record, checked: a kind this board knows, a place, a style in range and the props
 * its kind needs (its defaults fill what is left out). Throws `shape_invalid` with the reason.
 */
export function checkShape(editor: Editor, value: unknown): ShapeRecord {
	if (!isObject(value)) throw new ArtifactError('shape_invalid', 'A shape must be an object.');
	const where = `Shape ${typeof value.id === 'string' ? value.id : '(no id)'}`;
	if (!isShapeId(value.id)) {
		throw new ArtifactError(
			'shape_invalid',
			`${where}: \`id\` must be 1 to 120 letters, digits or _ . : -`
		);
	}
	if (value.type !== 'shape')
		throw new ArtifactError('shape_invalid', `${where}: \`type\` must be "shape".`);
	if (typeof value.kind !== 'string' || !editor.hasUtil(value.kind)) {
		throw new ArtifactError('shape_invalid', `${where}: unknown kind "${String(value.kind)}".`);
	}
	if (typeof value.parentId !== 'string' || !value.parentId) {
		throw new ArtifactError('shape_invalid', `${where}: \`parentId\` is missing.`);
	}
	if (typeof value.index !== 'string' || !value.index) {
		throw new ArtifactError('shape_invalid', `${where}: \`index\` is missing.`);
	}
	try {
		indexBetween(value.index);
	} catch {
		throw new ArtifactError('shape_invalid', `${where}: \`index\` is not a valid stacking index.`);
	}
	if (!isNumber(value.x) || !isNumber(value.y)) {
		throw new ArtifactError('shape_invalid', `${where}: \`x\` and \`y\` must be numbers.`);
	}
	if (value.rotation !== undefined && !isNumber(value.rotation)) {
		throw new ArtifactError('shape_invalid', `${where}: \`rotation\` must be a number.`);
	}
	if (value.locked !== undefined && typeof value.locked !== 'boolean') {
		throw new ArtifactError('shape_invalid', `${where}: \`locked\` must be true or false.`);
	}
	if (value.props !== undefined && !isObject(value.props)) {
		throw new ArtifactError('shape_invalid', `${where}: \`props\` must be an object.`);
	}
	const props = {
		...(editor.util(value.kind).defaultProps() as Record<string, unknown>),
		...(value.props as Record<string, unknown> | undefined)
	};
	for (const key of NUMBER_PROPS[value.kind] ?? []) {
		if (!isNumber(props[key])) {
			throw new ArtifactError('shape_invalid', `${where}: \`props.${key}\` must be a number.`);
		}
	}
	if (value.kind === 'geo' && !(GEO_KINDS as readonly unknown[]).includes(props.geo)) {
		throw new ArtifactError('shape_invalid', `${where}: unknown geo "${String(props.geo)}".`);
	}
	if (value.kind === 'draw' && !Array.isArray(props.points)) {
		throw new ArtifactError('shape_invalid', `${where}: \`props.points\` must be a list.`);
	}
	for (const key of ['text', 'name']) {
		if (props[key] !== undefined && typeof props[key] !== 'string') {
			throw new ArtifactError('shape_invalid', `${where}: \`props.${key}\` must be text.`);
		}
	}
	return {
		id: value.id,
		type: 'shape',
		kind: value.kind,
		parentId: value.parentId,
		index: value.index,
		x: value.x,
		y: value.y,
		...(value.rotation ? { rotation: value.rotation } : {}),
		...(value.locked ? { locked: true } : {}),
		style: checkStyle(value.style, where),
		props
	};
}

/**
 * A whole set of shapes, checked one by one and against each other: no id twice, and every
 * parent is the page or a shape of the set.
 */
export function checkShapes(values: unknown): ShapeRecord[] {
	if (!Array.isArray(values)) throw new ArtifactError('file_invalid', 'The shapes must be a list.');
	const editor = boardEditor();
	const shapes = values.map((value) => checkShape(editor, value));
	const ids = new Set<string>();
	for (const shape of shapes) {
		if (ids.has(shape.id))
			throw new ArtifactError('shape_invalid', `Shape ${shape.id} is there twice.`);
		ids.add(shape.id);
	}
	for (const shape of shapes) {
		if (shape.parentId !== PAGE_ID && !ids.has(shape.parentId)) {
			throw new ArtifactError(
				'shape_invalid',
				`Shape ${shape.id}: its parent ${shape.parentId} is not on the board.`
			);
		}
	}
	return shapes;
}

/**
 * Reads a board file (the object, or its JSON text), or a document file of the engine itself.
 * Throws `file_invalid` or `shape_invalid`.
 */
export function parseBoardFile(input: unknown): { title?: string; shapes: ShapeRecord[] } {
	let file = input;
	if (typeof input === 'string') {
		try {
			file = JSON.parse(input);
		} catch {
			throw new ArtifactError('file_invalid', 'The board file is not valid JSON.');
		}
	}
	if (!isObject(file) || !Array.isArray(file.records) || typeof file.version !== 'number') {
		throw new ArtifactError(
			'file_invalid',
			`A board file is { "format": "${BOARD_FORMAT}", "title", "version", "records" }.`
		);
	}
	if (file.format !== undefined && file.format !== BOARD_FORMAT) {
		throw new ArtifactError('file_invalid', `A board file has "format": "${BOARD_FORMAT}".`);
	}
	if (file.version > SCHEMA_VERSION) {
		throw new ArtifactError(
			'file_invalid',
			`This file was written with record version ${file.version}; version ${SCHEMA_VERSION} is the newest read here.`
		);
	}
	const records: unknown[] = file.records;
	const typeOf = (r: unknown) => (isObject(r) ? r.type : undefined);
	const pages = records.filter((r) => typeOf(r) === 'page') as Record<string, unknown>[];
	if (pages.length > 1) {
		throw new ArtifactError('file_invalid', 'A board holds one page for now; this file has more.');
	}
	if (records.some((r) => typeOf(r) === 'asset')) {
		throw new ArtifactError(
			'file_invalid',
			'A board holds no pictures for now; this file has some.'
		);
	}
	const others = records.filter((r) => typeOf(r) !== 'page');
	// The file's page becomes the board's one page, whatever its id was.
	const pageId = pages[0]?.id;
	const shapes = others.map((r) =>
		isObject(r) && typeof pageId === 'string' && r.parentId === pageId
			? { ...r, parentId: PAGE_ID }
			: r
	);
	return {
		title: typeof file.title === 'string' && file.title.trim() ? file.title : undefined,
		shapes: checkShapes(shapes)
	};
}

/**
 * The board as a file: its page, then its shapes sorted by id, so the same board always gives
 * the same file. Records a board does not hold (another page, a picture) are left out.
 */
export function toBoardFile(title: string, records: readonly DrawRecord[]): BoardFile {
	const page: PageRecord = records.find(
		(r): r is PageRecord => r.type === 'page' && r.id === PAGE_ID
	) ?? { id: PAGE_ID, type: 'page', name: 'Page 1', index: indexBetween() };
	const shapes = records
		.filter((r): r is ShapeRecord => r.type === 'shape')
		.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	return { format: BOARD_FORMAT, title, version: SCHEMA_VERSION, records: [page, ...shapes] };
}

/** The engine's record version boards are written with. */
export { SCHEMA_VERSION };
