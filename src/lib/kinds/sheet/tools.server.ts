import type { Id } from '#convex/_generated/dataModel.js';
import {
	ALIGNS,
	applySheetOps,
	NUMBER_FORMATS,
	parseCsv,
	parseRange,
	rangeName,
	readSheet,
	recordName,
	recordsFromRows,
	Sheet,
	SHEET_VERSION,
	sheetErrors,
	toCsv,
	type SheetRecord
} from '@klementine/svelte-sheet/core';
import { standing } from './comments.js';
import { asArtifactErrors } from './errors.js';
import { parseSheetFile, toSheetFile } from './file.js';
import { sheetSync } from './sync-rules.js';
import {
	AgentError,
	str,
	type CommentRead,
	type KindTools,
	type Tool
} from '#lib/server/agent-core.js';
import { baseRevOf, createLive, editLive, readLive, type StoredRecord } from '#lib/server/live.js';

/*
 * The agent's tools for a sheet (a spreadsheet): make one, read it, change it in place. An agent
 * works in addresses and typed values (the engine's `applySheetOps`); here they become the
 * sheet's records, checked on the way.
 */

const VALUE =
	'A value is a number, text, true or false, null for an empty cell, or a formula as text starting with "=" (English function names, a decimal point, e.g. "=SUM(B2:B5)*1.1").';

const ROWS_SCHEMA = {
	type: 'array',
	description: `A table: a list of rows, each a list of values. ${VALUE}`,
	items: { type: 'array', items: {} }
} as const;

const SHEET_TOOLS: Tool[] = [
	{
		name: 'sheet_create',
		description:
			'Make a spreadsheet your team can open and change live. Pass `rows` (a table that starts at A1), or `csv`, or a sheet `file` (what Export gives, to bring a sheet back as it was). Returns the artifact id, the sheet `rev`, the `range` written, the cells that show an error, and the URL to give the user.',
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string', description: 'Short title shown above the sheet.' },
				context: { type: 'string', description: 'What the sheet is for, in a sentence.' },
				rows: ROWS_SCHEMA,
				csv: { type: 'string', description: 'The table as CSV (comma separated, RFC 4180).' },
				file: {
					type: 'object',
					description: 'A sheet file: { "format": "tiles-sheet", "title", "version", "cells" }.'
				}
			},
			required: ['title']
		}
	},
	{
		name: 'sheet_read',
		description:
			'Read a sheet as it is right now, people’s changes included. Returns its `rev`, the `range` covered (the used part, or the `range` you ask for), `rows` (what is typed: numbers, text, formulas starting with "=", null for empty cells) and `values` (what the cells show: formulas worked out, errors as text such as "#DIV/0!"). Read before you edit, and pass the `rev` you read as `baseRev`. With format "csv" you get the values as CSV, with "file" the sheet file (styles, column widths and kinds of cells included: a checkbox, a dropdown with its options, a small graph with its range).',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				range: {
					type: 'string',
					description: 'The part to read, like "A1:D20". Default: the used part.'
				},
				format: { type: 'string', enum: ['cells', 'csv', 'file'], description: 'Default: cells.' }
			},
			required: ['artifactId']
		}
	},
	{
		name: 'sheet_edit',
		description:
			'Change a sheet in place. `clear` empties ranges, `write` puts tables of values down, `format` sets how ranges are shown, `widths` sets column widths; they run in that order as one change. Pass `baseRev` from your last sheet_read: if someone changed a cell you write since then, nothing is written and you get `changed_since_read` with those cells; read again and decide. Cells you do not name are never touched. Returns the new `rev` and the cells that now show an error. A cell people made a checkbox, a dropdown or a small graph keeps that when you write into it (a checkbox holds true or false); kinds of cells cannot be set from here. Rows and columns cannot be put in or taken out from here yet: people do that in the sheet, and every address you pass names the sheet as it stands when you read it.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				baseRev: { type: 'number', description: 'The `rev` from your last sheet_read.' },
				title: { type: 'string', description: 'A new title for the sheet.' },
				clear: {
					type: 'array',
					items: { type: 'string' },
					description:
						'Ranges to empty (what is typed, how it is shown, and a checkbox, dropdown or small graph), like "A1:C10" or "B2".'
				},
				write: {
					type: 'array',
					description: 'Tables to put down, each with its top-left corner at the cell `at`.',
					items: {
						type: 'object',
						properties: {
							at: { type: 'string', description: 'The top-left cell, like "B2".' },
							rows: ROWS_SCHEMA
						},
						required: ['at', 'rows']
					}
				},
				format: {
					type: 'array',
					description: 'How ranges are shown. Only the keys you pass change.',
					items: {
						type: 'object',
						properties: {
							range: { type: 'string', description: 'Like "B2:B10".' },
							bold: { type: 'boolean' },
							italic: { type: 'boolean' },
							align: { type: 'string', enum: [...ALIGNS] },
							format: {
								type: 'string',
								enum: [...NUMBER_FORMATS],
								description:
									'How numbers are shown: auto (as typed), number (1,234.50), percent, eur, usd.'
							},
							decimals: { type: 'number', description: 'Digits after the decimal point, 0 to 10.' }
						},
						required: ['range']
					}
				},
				widths: {
					type: 'object',
					description:
						'Column widths in px by column letter, like { "A": 180 }. null puts a column back to the usual.'
				}
			},
			required: ['artifactId']
		}
	}
];

const toRecord = (record: SheetRecord) => ({ id: record.id, json: JSON.stringify(record) });

/** A sheet with no screen on the stored records. One that cannot be read is left out. */
function sheetOn(records: StoredRecord[]): Sheet {
	return new Sheet(
		records.flatMap((r) => {
			const record = sheetSync.read(r.json, r.id);
			return record ? [record] : [];
		})
	);
}

async function sheetCreate(args: Record<string, unknown>, token: string, origin: string) {
	const context = args.context === undefined ? undefined : str(args.context, 'context');
	const given = ['rows', 'csv', 'file'].filter((key) => args[key] !== undefined);
	if (given.length > 1) {
		throw new AgentError('argument_invalid', 'Pass one of `rows`, `csv` or `file`, not several.');
	}
	let fileTitle: string | undefined;
	let records: SheetRecord[];
	if (args.file !== undefined) {
		const file = parseSheetFile(args.file);
		fileTitle = file.title;
		records = file.records;
	} else {
		const rows = args.csv !== undefined ? parseCsv(str(args.csv, 'csv')) : args.rows;
		records = rows === undefined ? [] : recordsFromRows(rows);
	}
	const title = args.title === undefined && fileTitle ? fileTitle : str(args.title, 'title');
	const created = await createLive({
		token,
		kind: 'sheet',
		title,
		context,
		records: records.map(toRecord),
		schema: SHEET_VERSION
	});
	const made = new Sheet(records);
	const used = made.used();
	const errors = sheetErrors(made);
	return {
		artifactId: created.artifactId,
		rev: created.rev,
		range: used ? rangeName(used) : null,
		...(errors.length > 0 ? { errors } : {}),
		url: `${origin}/a/${created.artifactId}`,
		note: 'Give this URL to the user. Keep artifactId and rev for sheet_read and sheet_edit.'
	};
}

async function sheetRead(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const format = args.format ?? 'cells';
	if (format !== 'cells' && format !== 'csv' && format !== 'file') {
		throw new AgentError('argument_invalid', '`format` must be "cells", "csv" or "file".');
	}
	const asked = args.range === undefined ? undefined : parseRange(str(args.range, 'range'));
	if (args.range !== undefined && !asked) {
		throw new AgentError(
			'range_invalid',
			`"${String(args.range)}" is not a range on the sheet (like "A1:D20").`
		);
	}
	const stored = await readLive(token, artifactId, 'sheet');
	const sheet = sheetOn(stored.records);
	const head = {
		artifactId,
		title: stored.title,
		rev: stored.rev,
		url: `${origin}/a/${artifactId}`
	};
	if (format === 'file')
		return { ...head, file: toSheetFile(stored.title, sheet.store.snapshot()) };
	if (format === 'csv') return { ...head, csv: toCsv(sheet) };
	return { ...head, context: stored.context, ...readSheet(sheet, asked) };
}

async function sheetEdit(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	// The sheet the edit was last worked out on: a record is named by where it stands there.
	let sheet: Sheet | undefined;
	const edit = await editLive({
		token,
		artifactId,
		kind: 'sheet',
		baseRev: baseRevOf(args.baseRev, 'sheet'),
		title: args.title === undefined ? undefined : str(args.title, 'title'),
		name: (id) => (sheet ? recordName(sheet, id) : id),
		work: (current) => {
			sheet = sheetOn(current.records);
			const changes = applySheetOps(sheet, {
				clear: args.clear,
				write: args.write,
				format: args.format,
				widths: args.widths
			});
			return {
				put: changes.put.map(toRecord),
				remove: changes.remove,
				result: sheetErrors(sheet)
			};
		}
	});
	if (!edit.changed) return { artifactId, rev: edit.rev, note: 'Nothing to change.' };
	return {
		artifactId,
		rev: edit.rev,
		changed: edit.put + edit.removed,
		...(edit.result.length > 0 ? { errors: edit.result } : {}),
		url: `${origin}/a/${artifactId}`,
		note: 'Done. People with the sheet open see it now.'
	};
}

/**
 * Runs a sheet tool; undefined when `name` is not one. What the engine refuses (a cell, a
 * range, a file) reaches the agent under its own code, not as `internal` (errors.ts).
 */
function callSheetTool(
	name: string,
	args: Record<string, unknown>,
	token: string,
	origin: string
): Promise<unknown> | undefined {
	const run =
		name === 'sheet_create'
			? sheetCreate
			: name === 'sheet_read'
				? sheetRead
				: name === 'sheet_edit'
					? sheetEdit
					: undefined;
	return run && asArtifactErrors((): Promise<unknown> => run(args, token, origin));
}

/**
 * A sheet's comments for an agent: each one on cells says where those cells stand now. The
 * sheet is read only when a comment is on cells. A way into the kind like the tools: what the
 * engine refuses leaves as this app's error.
 */
function commentsStanding<T extends CommentRead>(
	comments: T[],
	token: string,
	artifactId: string
): Promise<T[]> {
	return asArtifactErrors(async () => {
		if (!comments.some((comment) => comment.on.kind === 'record' && comment.on.detail)) {
			return comments;
		}
		const stored = await readLive(token, artifactId as Id<'artifacts'>, 'sheet');
		return standing(sheetOn(stored.records), comments);
	});
}

export const sheetTools: KindTools = {
	tools: SHEET_TOOLS,
	comments: { kind: 'sheet', standing: commentsStanding },
	call: callSheetTool
};
