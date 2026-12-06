import { useQuery } from 'convex-svelte';
import { api } from '#convex/_generated/api.js';
import { codeOf } from '#lib/i18n.js';
import { isLinked, KIND_TABLES, type Table, type TableSource } from '#lib/kinds/tables.js';
import { ArtifactError } from './error.js';
import { tablesAreStill } from './still-tables.js';

/**
 * A table source on a screen (src/lib/kinds/tables.ts): the rows a card or a slide keeps
 * itself, or the range of another tile it reads, followed live. Exactly one state at a time:
 * - `loading`: the other tile is on its way;
 * - `ready`: `table` is what to show (it may be empty);
 * - `failed`: `code` says why (`artifact_not_found`: the tile is gone, in the trash or not this
 *   person's to see; `kind_mismatch`: it has no table; `range_invalid`;
 *   `aggregate_column_missing`: a column it sums up is not in the first row; else a code of
 *   the data layer).
 */
export type TableView = {
	readonly state: 'loading' | 'ready' | 'failed';
	readonly table: Table;
	readonly code: string | undefined;
	/** Rows of the other tile left out to stay within what a table holds (the first and the last stay). */
	readonly cut: number;
	/** The tile it reads, when it reads one: for „From …“ under the card. */
	readonly from: { id: string; title: string } | undefined;
};

const NONE: Table = [];

/** Call it while the component is set up. A source left out is an empty, ready table. */
export function useTable(source: () => TableSource | undefined): TableView {
	if (tablesAreStill()) return stillTable(source);
	const linked = $derived.by(() => {
		const s = source();
		return s && isLinked(s) ? s : undefined;
	});
	const head = useQuery(api.live.get, () => (linked ? { artifactId: linked.sheet } : 'skip'));
	const records = useQuery(api.live.records, () =>
		linked ? { artifactId: linked.sheet } : 'skip'
	);

	// The other tile's records read out by its kind's reader, loaded when first needed.
	let read = $state<{ table: Table; cut: number } | { code: string } | undefined>();
	$effect(() => {
		const range = linked?.range;
		const aggregate = linked?.aggregate;
		const kind = head.data?.kind;
		const stored = records.data?.records;
		if (!linked || !kind || !stored) {
			read = undefined;
			return;
		}
		const load = KIND_TABLES[kind];
		if (!load) {
			read = { code: 'kind_mismatch' };
			return;
		}
		let stale = false;
		void load().then((reader) => {
			if (stale) return;
			try {
				const { rows, cut } = reader(stored, range, aggregate);
				read = { table: rows, cut };
			} catch (e) {
				read = { code: e instanceof ArtifactError ? e.code : 'internal' };
			}
		});
		return () => {
			stale = true;
		};
	});

	const failure = $derived.by(() => {
		if (!linked) return undefined;
		const error = head.error ?? records.error;
		if (error) return codeOf(error) ?? 'internal';
		return read && 'code' in read ? read.code : undefined;
	});

	return {
		get state() {
			const s = source();
			if (!s || !isLinked(s)) return 'ready';
			if (failure) return 'failed';
			return read && 'table' in read ? 'ready' : 'loading';
		},
		get table() {
			const s = source();
			if (!s) return NONE;
			if (!isLinked(s)) return s.rows;
			return read && 'table' in read ? read.table : NONE;
		},
		get cut() {
			return linked && !failure && read && 'table' in read ? read.cut : 0;
		},
		get code() {
			return failure;
		},
		get from() {
			return linked && head.data ? { id: head.data.id, title: head.data.title } : undefined;
		}
	};
}

/** The rows as they are; a source that names another tile has nothing to show here. */
const stillTable = (source: () => TableSource | undefined): TableView => ({
	get state() {
		return isLinked(source()) ? 'failed' : 'ready';
	},
	get table() {
		const s = source();
		return s && !isLinked(s) ? s.rows : NONE;
	},
	get code() {
		return isLinked(source()) ? 'artifact_not_found' : undefined;
	},
	cut: 0,
	from: undefined
});
