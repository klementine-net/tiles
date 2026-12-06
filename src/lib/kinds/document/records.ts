import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { LIMITS } from '../../errors.ts';
import { ArtifactError } from '../../live/error.ts';
import { readRef } from '../../pictures/ref.ts';
import { BLOCK_TYPES, compactBlock, mergeRuns, runsText, type Block, type Run } from './blocks.ts';

/*
 * A document as records: one record per block (a paragraph, a heading, a list item, …), kept in
 * the shared store like a sheet's cells, so two people (or a person and an agent) change
 * different paragraphs without touching each other's. A block keeps its id for its whole life:
 * notes anchor to it, and an agent replaces it by id.
 *
 * The order of the blocks is a fractional key (`order`) on each record, so a block goes in
 * between two others without renumbering anyone. Two writers can make the same key at once;
 * every sort breaks ties by id, so all screens show the same order.
 */

/** The version of the record shape below; kept with every document. */
export const DOCUMENT_VERSION = 1;

/** One block as a record: its place, and the block without its id (the record carries that). */
export type BlockRecord = { id: string; type: 'block'; order: string; block: Omit<Block, 'id'> };

/** A block with its place, as the diff and the screens work with them. */
export type PlacedBlock = Block & { order: string };

/** The marks a run may carry (Markdown's emphasis, strong, strikethrough and code). */
export const MARKS = ['strong', 'em', 'del', 'code'] as const;

const ORDER = /^[0-9A-Za-z]{1,400}$/;
const ID = /^[\w:.-]{1,120}$/;

/** A new block's id: random, so blocks made at the same moment on two screens never clash. */
export function newBlockId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(12));
	return 'b_' + Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

/** A key strictly between two others; undefined is an open end. */
export const orderBetween = (below?: string, above?: string): string =>
	generateKeyBetween(below ?? null, above ?? null);

/** `count` ascending keys strictly between two others (short, however many). */
export const ordersBetween = (
	below: string | undefined,
	above: string | undefined,
	count: number
) => generateNKeysBetween(below ?? null, above ?? null, count);

/** Sorts by place, then by id, so equal keys order the same everywhere. */
export function byOrder(
	a: { order: string; id: string },
	b: { order: string; id: string }
): number {
	if (a.order !== b.order) return a.order < b.order ? -1 : 1;
	return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export const recordOf = (block: Block, order: string): BlockRecord => {
	const { id, ...rest } = compactBlock(block);
	return { id, type: 'block', order, block: rest };
};

/** The records a new document starts with: these blocks in order, each under an id of its own. */
export function startRecords(blocks: Block[]): BlockRecord[] {
	const orders = ordersBetween(undefined, undefined, blocks.length);
	return blocks.map((block, i) => recordOf({ ...block, id: newBlockId() }, orders[i]));
}

export const placedOf = (record: BlockRecord): PlacedBlock => ({
	id: record.id,
	order: record.order,
	...record.block
});

/** The blocks of a document in reading order. */
export function placedBlocks(records: Iterable<BlockRecord>): PlacedBlock[] {
	return [...records].map(placedOf).sort(byOrder);
}

const fail = (detail: string): never => {
	throw new ArtifactError('record_invalid', detail);
};

function checkRun(value: unknown, where: string): Run {
	const run = value as { text?: unknown; marks?: unknown; href?: unknown } | null;
	if (!run || typeof run !== 'object' || typeof run.text !== 'string') {
		fail(`${where}: every run needs \`text\`.`);
	}
	const marks = run!.marks;
	if (
		marks !== undefined &&
		(!Array.isArray(marks) || !marks.every((m) => (MARKS as readonly unknown[]).includes(m)))
	) {
		fail(`${where}: \`marks\` may hold ${MARKS.join(', ')}.`);
	}
	const href = run!.href;
	if (href !== undefined && (typeof href !== 'string' || href.length > 2000)) {
		fail(`${where}: \`href\` must be a link of up to 2000 characters.`);
	}
	return {
		text: run!.text as string,
		marks: (marks as string[] | undefined)?.length ? [...new Set(marks as string[])] : undefined,
		href: (href as string | undefined) || undefined
	};
}

/**
 * A record as it may be stored: the right shape, a known block type, runs whose text adds up.
 * The text is worked out from the runs, never taken as sent.
 */
export function checkRecord(value: unknown): BlockRecord {
	const r = value as Partial<BlockRecord> | null;
	if (!r || typeof r !== 'object' || r.type !== 'block') fail('A record must be a block.');
	if (typeof r!.id !== 'string' || !ID.test(r!.id))
		fail('A block needs an id of 1 to 120 characters.');
	const where = `Block ${r!.id}`;
	if (typeof r!.order !== 'string' || !ORDER.test(r!.order))
		fail(`${where}: \`order\` is not a key.`);
	const b = r!.block as Partial<Block> | undefined;
	if (!b || typeof b !== 'object') fail(`${where}: \`block\` is missing.`);
	if (!BLOCK_TYPES.includes(b!.type as Block['type'])) fail(`${where}: unknown type.`);
	if (!Array.isArray(b!.runs)) fail(`${where}: \`runs\` must be a list.`);
	const runs = mergeRuns(b!.runs!.map((run) => checkRun(run, where)));
	const text = runsText(runs);
	if (text.length > LIMITS.blockText) {
		fail(`${where}: at most ${LIMITS.blockText} characters.`);
	}
	const level = b!.level;
	if (level !== undefined && (!Number.isInteger(level) || level < 0 || level > 9)) {
		fail(`${where}: \`level\` must be a whole number from 0 to 9.`);
	}
	if (b!.ordered !== undefined && typeof b!.ordered !== 'boolean') {
		fail(`${where}: \`ordered\` must be true or false.`);
	}
	if (b!.lang !== undefined && (typeof b!.lang !== 'string' || b!.lang.length > 40)) {
		fail(`${where}: \`lang\` must be a short name.`);
	}
	const picture = readRef(b!.picture)?.ref;
	if ((b!.type === 'picture') !== (picture !== undefined)) {
		fail(`${where}: a picture, and only a picture, names its file.`);
	}
	return recordOf(
		{
			id: r!.id!,
			type: b!.type as Block['type'],
			level: level,
			ordered: b!.ordered,
			lang: b!.lang || undefined,
			picture,
			runs,
			text
		},
		r!.order!
	);
}
