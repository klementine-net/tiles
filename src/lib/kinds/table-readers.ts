import type { Kind } from './records.ts';
import { sheetTable } from './sheet/table.ts';
import type { KindTable } from './tables.ts';

/** The readers of tables.ts, here at once: for the data layer, which loads no code later. */
export const TABLE_READERS: Partial<Record<Kind, KindTable>> = { sheet: sheetTable };
