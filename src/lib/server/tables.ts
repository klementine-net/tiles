import type { Id } from '#convex/_generated/dataModel.js';
import type { LiveKind } from '#lib/kinds/records.js';
import { isLinked, KIND_TABLES, type Table, type TableSource } from '#lib/kinds/tables.js';
import { describeError } from './agent-core.js';
import { readLive } from './live.js';

/*
 * What a table source shows right now, for an agent's read: the rows a card or a slide keeps
 * itself, or the range of the tile it reads, through that kind's reader (src/lib/kinds/tables.ts).
 * A source that cannot be read answers with why, so one broken card never fails the whole read.
 */

/** `rowsLeftOut`: rows of a long sheet between its first row and the ones shown (src/lib/kinds/tables.ts). */
export type SourceRead =
	{ rows: Table; rowsLeftOut?: number } | { error: { code: string; detail: string } };

export async function readTable(token: string, source: TableSource): Promise<SourceRead> {
	if (!isLinked(source)) return { rows: source.rows };
	let last: unknown;
	// The id says nothing about the kind, so each kind that has a table is asked for it.
	for (const kind of Object.keys(KIND_TABLES) as LiveKind[]) {
		try {
			const stored = await readLive(token, source.sheet as Id<'artifacts'>, kind);
			const reader = await KIND_TABLES[kind]!();
			const { rows, cut } = reader(stored.records, source.range, source.aggregate);
			return cut > 0 ? { rows, rowsLeftOut: cut } : { rows };
		} catch (e) {
			last = e;
			if (describeError(e).code !== 'kind_mismatch') break;
		}
	}
	const { code, detail } = describeError(last);
	return { error: { code, detail } };
}
