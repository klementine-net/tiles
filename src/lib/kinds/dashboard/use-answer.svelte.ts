import { useConvexClient, useQuery } from 'convex-svelte';
import { api } from '#convex/_generated/api.js';
import { codeOf } from '#lib/i18n.js';
import { QUERY_LIMITS, type QuerySource } from '#lib/queries/sql.js';
import type { Table } from '../tables.js';

/**
 * A card's query on its screen (convex/queries.ts): its latest answer, followed live, and the
 * runs it asks for. Exactly one state at a time:
 * - `loading`: no answer to this query yet (the first run is on its way, or the answer is);
 * - `ready`: `table` is the answer (it may be empty); `running` while a newer one is on its way;
 * - `failed`: `code` says why (`detail` in the server's own words), from the last run or from
 *   reading the answer.
 * It asks for a run when the card shows a query it has no answer to and when the answer is
 * older than `QUERY_LIMITS.refreshMinutes`, then every so often while it is shown; `refresh`
 * asks for one now (the card's retry and its menu's „Run again“).
 */
export type AnswerView = {
	readonly state: 'loading' | 'ready' | 'failed';
	readonly table: Table;
	readonly code: string | undefined;
	readonly detail: string | undefined;
	readonly cut: number;
	readonly ranAt: number | undefined;
	readonly running: boolean;
	/** Asks for a run now; a refusal of the asking itself shows as `failed`. */
	refresh: () => Promise<void>;
};

const NONE: Table = [];
const REFRESH_MS = QUERY_LIMITS.refreshMinutes * 60_000;
/** How soon a screen asks again when its own write of the card has not reached the server yet. */
const BEHIND_MS = 1_500;
/** How often it asks before it takes the card for gone (`card_not_found`). */
const BEHIND_TIMES = 20;

/** Call it while the component is set up; `of` gives the card's query, or nothing (skipped). */
export function useAnswer(
	of: () => { dashboard: string; card: string; query: QuerySource } | undefined
): AnswerView {
	const client = useConvexClient();
	const result = useQuery(api.queries.result, () => {
		const o = of();
		return o ? { artifactId: o.dashboard, card: o.card } : 'skip';
	});
	/** A refusal of asking for a run (the card is gone, no access): said on the card. */
	let askFailed = $state<string | undefined>();
	let now = $state(Date.now());

	// The answer is this query's only when it is for the same connection and SQL.
	const own = $derived.by(() => {
		const o = of();
		const r = result.data;
		return o && r && r.connectionId === o.query.connection && r.sql === o.query.sql ? r : undefined;
	});
	const table = $derived.by((): Table => {
		if (!own?.rows) return NONE;
		try {
			return JSON.parse(own.rows) as Table;
		} catch {
			return NONE;
		}
	});

	async function ask(force: boolean, times = 0) {
		const o = of();
		if (!o) return;
		askFailed = undefined;
		try {
			const answer = await client.mutation(api.queries.request, {
				artifactId: o.dashboard,
				card: o.card,
				connection: o.query.connection,
				sql: o.query.sql,
				force
			});
			if (answer !== 'behind') return;
			if (times >= BEHIND_TIMES) askFailed = 'card_not_found';
			else setTimeout(() => void ask(force, times + 1), BEHIND_MS);
		} catch (e) {
			askFailed = codeOf(e) ?? 'internal';
		}
	}

	// A minute's tick: what is due is asked for as the time passes.
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 60_000);
		return () => clearInterval(timer);
	});

	// No answer to this query yet, or one older than the cadence and nothing on its way: ask.
	$effect(() => {
		const o = of();
		if (!o || result.isLoading || result.error) return;
		const r = own;
		const due = !r || (!r.running && (r.ranAt === undefined || now - r.ranAt >= REFRESH_MS));
		if (due) void ask(false);
	});

	const failure = $derived.by((): { code: string; detail?: string } | undefined => {
		if (!of()) return undefined;
		if (result.error) return { code: codeOf(result.error) ?? 'internal' };
		if (askFailed) return { code: askFailed };
		if (own?.error && !own.running) return own.error;
		return undefined;
	});

	return {
		get state() {
			if (failure) return 'failed';
			return own && own.ranAt !== undefined && !own.error ? 'ready' : 'loading';
		},
		get table() {
			return table;
		},
		get code() {
			return failure?.code;
		},
		get detail() {
			return failure?.detail;
		},
		get cut() {
			return own?.cut ?? 0;
		},
		get ranAt() {
			return own?.ranAt;
		},
		get running() {
			return own?.running ?? false;
		},
		refresh: () => ask(true)
	};
}
