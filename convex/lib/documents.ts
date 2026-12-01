import type { Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import type { Block } from '../../src/lib/kinds/document/blocks';
import {
	checkRecord,
	placedBlocks,
	type BlockRecord,
	type PlacedBlock
} from '../../src/lib/kinds/document/records';
import { readRecords } from './live';

/*
 * A document's blocks as the server reads them: its records, checked, in reading order. A record
 * that does not read as a block is left out rather than breaking the whole document.
 */

function parse(json: string): BlockRecord | undefined {
	try {
		return checkRecord(JSON.parse(json));
	} catch {
		return undefined;
	}
}

/** Every block of the document, in reading order. */
export async function documentBlocks(
	ctx: QueryCtx,
	artifactId: Id<'artifacts'>
): Promise<PlacedBlock[]> {
	const records = await readRecords(ctx, artifactId);
	return placedBlocks(records.map((r) => parse(r.json)).filter((r): r is BlockRecord => !!r));
}

/** One block of the document, by its id; undefined when there is none. */
export async function documentBlock(
	ctx: QueryCtx,
	artifactId: Id<'artifacts'>,
	blockId: string
): Promise<Block | undefined> {
	const row = await ctx.db
		.query('records')
		.withIndex('by_artifact_and_record', (q) =>
			q.eq('artifactId', artifactId).eq('recordId', blockId)
		)
		.unique();
	const record = row && parse(row.json);
	return record ? { id: record.id, ...record.block } : undefined;
}
