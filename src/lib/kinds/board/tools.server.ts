import { ALIGNS, COLORS, FILLS, FONTS, LOOKS, SIZES } from '@klementine/svelte-draw/core';
import type { Id } from '#convex/_generated/dataModel.js';
import {
	boardEditor,
	parseBoardFile,
	SCHEMA_VERSION,
	toBoardFile,
	type BoardRecord
} from './format.js';
import { applyOps, describeShapes, SIMPLE_TYPES } from './shapes.js';
import { AgentError, str, type KindTools, type Tool } from '#lib/server/agent-core.js';
import { baseRevOf, createLive, editLive, readLive, type StoredRecord } from '#lib/server/live.js';

/*
 * The agent's tools for a board (a whiteboard): make one, read it, change it in place. An agent
 * writes plain shapes (shapes.ts); the whiteboard engine turns them into records
 * here, so what an agent sends is always a shape the canvas can draw.
 */

/** A shape as an agent writes it (shapes.ts). The style values are the engine's own lists. */
const SHAPE_SCHEMA = {
	type: 'object',
	properties: {
		id: {
			type: 'string',
			description: 'Your own id (letters, digits, _ . : -); made up for you when left out.'
		},
		type: {
			type: 'string',
			enum: [...SIMPLE_TYPES],
			description:
				'A closed outline (rectangle, ellipse, diamond, …), text, note (a sticky note), line, arrow, frame or picture.'
		},
		x: {
			type: 'number',
			description: 'Left edge on the page (inside a frame: in the frame). A line’s start.'
		},
		y: { type: 'number', description: 'Top edge; y grows downward.' },
		w: { type: 'number' },
		h: { type: 'number' },
		x2: { type: 'number', description: 'Lines only: where the line ends.' },
		y2: { type: 'number' },
		from: { type: 'string', description: 'Lines only: id of the shape the start attaches to.' },
		to: { type: 'string', description: 'Lines only: id of the shape the end attaches to.' },
		text: {
			type: 'string',
			description:
				'The words in the shape or on the line; a frame’s name; what a picture shows, in words.'
		},
		picture: {
			type: 'string',
			description:
				'Pictures only: the reference picture_add answered. `w` or `h` alone keeps its proportions.'
		},
		parent: { type: 'string', description: 'Id of the frame the shape sits in.' },
		color: { type: 'string', enum: [...COLORS] },
		fill: { type: 'string', enum: [...FILLS] },
		size: { type: 'string', enum: [...SIZES], description: 'Stroke width and text size.' },
		look: { type: 'string', enum: [...LOOKS] },
		font: { type: 'string', enum: [...FONTS] },
		align: { type: 'string', enum: [...ALIGNS] },
		rotation: { type: 'number', description: 'In radians.' },
		locked: { type: 'boolean' }
	}
} as const;

const BOARD_TOOLS: Tool[] = [
	{
		name: 'board_create',
		description:
			'Make a whiteboard your team can open and change live. Pass `shapes` (see board_edit for a shape) or a board `file` (what Download gives, to bring a board back as it was). Returns the artifact id, the board `rev`, the ids of the shapes in the order given, and the URL to give the user.',
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string', description: 'Short title shown above the board.' },
				context: { type: 'string', description: 'What the board is for, in a sentence.' },
				shapes: {
					type: 'array',
					description: 'The shapes to start with.',
					items: { $ref: '#/$defs/shape' }
				},
				file: {
					type: 'object',
					description: 'A board file: { "format": "tiles-board", "version": 1, "title", "shapes" }.'
				}
			},
			required: ['title'],
			$defs: { shape: SHAPE_SCHEMA }
		}
	},
	{
		name: 'board_read',
		description:
			'Read a board as it is right now, people’s changes included: its `rev` and its shapes, bottom to top, each with its id and the `rev` it last changed at. Read before you edit, and pass the `rev` you read as `baseRev`. With format "file" you get the board file instead.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				format: { type: 'string', enum: ['shapes', 'file'], description: 'Default: shapes.' }
			},
			required: ['artifactId']
		}
	},
	{
		name: 'board_edit',
		description:
			'Change a board in place: `remove` shape ids, `add` shapes, `update` shapes by id (only the fields you pass change). Runs in that order as one change, so an arrow can attach to a shape added in the same call (give the shape an `id`). Pass `baseRev` from your last board_read: if someone changed a shape you update or remove since then, nothing is written and you get `changed_since_read` with those ids; read again and decide. Shapes you did not touch are never overwritten.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				baseRev: { type: 'number', description: 'The `rev` from your last board_read.' },
				title: { type: 'string', description: 'A new title for the board.' },
				remove: {
					type: 'array',
					items: { type: 'string' },
					description: 'Ids of shapes to remove.'
				},
				add: { type: 'array', items: { $ref: '#/$defs/shape' } },
				update: {
					type: 'array',
					description: 'Shapes to change: `id` plus the fields to change.',
					items: { $ref: '#/$defs/shape' }
				}
			},
			required: ['artifactId'],
			$defs: { shape: SHAPE_SCHEMA }
		}
	}
];

const toInput = (record: BoardRecord) => ({ id: record.id, json: JSON.stringify(record) });

/** An editor with no screen on the board's stored records. */
function editorOn(records: StoredRecord[]) {
	return boardEditor(records.map((r) => JSON.parse(r.json) as BoardRecord));
}

async function boardCreate(args: Record<string, unknown>, token: string, origin: string) {
	const context = args.context === undefined ? undefined : str(args.context, 'context');
	let records: BoardRecord[];
	let added: string[] | undefined;
	let fileTitle: string | undefined;
	if (args.file !== undefined) {
		if (args.shapes !== undefined) {
			throw new AgentError('argument_invalid', 'Pass `shapes` or `file`, not both.');
		}
		const file = parseBoardFile(args.file);
		records = [...file.assets, ...file.shapes];
		fileTitle = file.title;
	} else {
		const result = applyOps(boardEditor(), { add: args.shapes });
		records = result.put;
		added = result.added;
	}
	const title = args.title === undefined && fileTitle ? fileTitle : str(args.title, 'title');
	const created = await createLive({
		token,
		kind: 'board',
		title,
		context,
		records: records.map(toInput),
		schema: SCHEMA_VERSION
	});
	return {
		artifactId: created.artifactId,
		rev: created.rev,
		shapeCount: records.filter(({ type }) => type === 'shape').length,
		...(added ? { ids: added } : {}),
		url: `${origin}/a/${created.artifactId}`,
		note: 'Give this URL to the user. Keep artifactId and rev for board_read and board_edit.'
	};
}

async function boardRead(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	if (args.format !== undefined && args.format !== 'shapes' && args.format !== 'file') {
		throw new AgentError('argument_invalid', '`format` must be "shapes" or "file".');
	}
	const board = await readLive(token, artifactId, 'board');
	const editor = editorOn(board.records);
	const head = { artifactId, title: board.title, rev: board.rev, url: `${origin}/a/${artifactId}` };
	if (args.format === 'file') {
		return { ...head, file: toBoardFile(board.title, editor.store.snapshot()) };
	}
	const revs = new Map(board.records.map((r) => [r.id, r.rev]));
	return { ...head, context: board.context, shapes: describeShapes(editor, revs) };
}

async function boardEdit(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const edit = await editLive({
		token,
		artifactId,
		kind: 'board',
		baseRev: baseRevOf(args.baseRev, 'board'),
		title: args.title === undefined ? undefined : str(args.title, 'title'),
		work: (current) => {
			const result = applyOps(editorOn(current.records), {
				add: args.add,
				update: args.update,
				remove: args.remove
			});
			return { put: result.put.map(toInput), remove: result.remove, result: result.added };
		}
	});
	if (!edit.changed) return { artifactId, rev: edit.rev, added: [], note: 'Nothing to change.' };
	return {
		artifactId,
		rev: edit.rev,
		added: edit.result,
		changed: edit.put,
		removed: edit.removed,
		url: `${origin}/a/${artifactId}`,
		note: 'Done. People with the board open see it now.'
	};
}

/** Runs a board tool; undefined when `name` is not one. */
function callBoardTool(
	name: string,
	args: Record<string, unknown>,
	token: string,
	origin: string
): Promise<unknown> | undefined {
	if (name === 'board_create') return boardCreate(args, token, origin);
	if (name === 'board_read') return boardRead(args, token, origin);
	if (name === 'board_edit') return boardEdit(args, token, origin);
	return undefined;
}

export const boardTools: KindTools = { tools: BOARD_TOOLS, pictures: true, call: callBoardTool };
