import { ConvexError } from 'convex/values';
import { api } from '#convex/_generated/api.js';
import type { Id } from '#convex/_generated/dataModel.js';
import { LIMITS } from '#lib/errors.js';
import { changedSince, changedSinceDetail } from '#lib/live/conflict.js';
import { ArtifactError } from '#lib/live/error.js';
import type { LiveKind } from '#lib/kinds/records.js';
import { AgentError, convex } from './agent-core.js';

/*
 * How an agent's tools reach a live artifact (a board, a sheet): create it, read it, and change
 * it without writing over what someone else changed. The kind's own tools
 * (src/lib/kinds/<kind>/tools.server.ts) turn what the agent says into records and back.
 */

export type StoredRecord = { id: string; json: string; rev: number };
export type RecordInput = { id: string; json: string };

/** Creates a live artifact with its first records. A big one arrives in several writes. */
export async function createLive(o: {
	token: string;
	kind: LiveKind;
	title: string;
	context?: string;
	records: RecordInput[];
	schema: number;
}): Promise<{ artifactId: Id<'artifacts'>; rev: number }> {
	if (o.records.length > LIMITS.liveRecords) {
		throw new AgentError(
			'artifact_too_large',
			`A ${o.kind} holds at most ${LIMITS.liveRecords} records; this one has ${o.records.length}.`
		);
	}
	const created = await convex().mutation(api.agent.liveCreate, {
		token: o.token,
		kind: o.kind,
		title: o.title,
		context: o.context,
		records: o.records.slice(0, LIMITS.liveWrite),
		schema: o.schema
	});
	let rev = created.rev;
	for (let i = LIMITS.liveWrite; i < o.records.length; i += LIMITS.liveWrite) {
		const next = await convex().mutation(api.agent.liveWrite, {
			token: o.token,
			artifactId: created.artifactId,
			kind: o.kind,
			baseRev: rev,
			put: o.records.slice(i, i + LIMITS.liveWrite),
			remove: [],
			existing: []
		});
		rev = next.rev;
	}
	return { artifactId: created.artifactId, rev };
}

/** The artifact as the server holds it right now. */
export function readLive(token: string, artifactId: Id<'artifacts'>, kind: LiveKind) {
	return convex().query(api.agent.liveRead, { token, artifactId, kind });
}

/** `baseRev` as the agent passed it: left out, or the `rev` of an earlier read. */
export function baseRevOf(value: unknown, kind: LiveKind): number | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
		throw new AgentError('argument_invalid', `\`baseRev\` must be the \`rev\` from ${kind}_read.`);
	}
	return value;
}

/**
 * An agent's edit. It is worked out (`work`) on the artifact as it is now. With `baseRev`, the
 * edit is refused when it would write over a record that changed after the agent last read
 * (`changed_since_read`). If the artifact changes between the read here and the write, the edit
 * is worked out again on the newer state, so a person's change is never written over unseen.
 */
export async function editLive<T>(o: {
	token: string;
	artifactId: Id<'artifacts'>;
	kind: LiveKind;
	baseRev: number | undefined;
	title: string | undefined;
	/** Turns the current records into what to write. Throws to refuse the edit. */
	work: (current: { title: string; rev: number; records: StoredRecord[] }) => {
		put: RecordInput[];
		remove: string[];
		result: T;
	};
	/** How a record's id reads to the agent (a cell's address); the id itself by default. */
	name?: (id: string) => string;
}): Promise<{ rev: number; put: number; removed: number; changed: boolean; result: T }> {
	for (let attempt = 0; ; attempt++) {
		const current = await readLive(o.token, o.artifactId, o.kind);
		const revs = new Map(current.records.map((r) => [r.id, r.rev]));
		const { put, remove, result } = o.work(current);
		if (o.baseRev !== undefined) {
			const stale = changedSince({ put, remove }, revs, o.baseRev);
			if (stale.length > 0) {
				const names = stale.map((id) => o.name?.(id) ?? id);
				// What the person who connected this agent asked for such a moment; without it (or
				// when it cannot be asked) the agent decides for itself.
				const note = await convex()
					.query(api.agent.clashNote, { token: o.token })
					.catch(() => null);
				throw new ArtifactError(
					'changed_since_read',
					changedSinceDetail({ baseRev: o.baseRev, names, kind: o.kind, note })
				);
			}
		}
		if (put.length + remove.length > LIMITS.liveWrite) {
			throw new AgentError(
				'artifact_too_large',
				`One edit changes at most ${LIMITS.liveWrite} records; this one changes ${put.length + remove.length}. Split it into several.`
			);
		}
		if (put.length === 0 && remove.length === 0 && o.title === undefined) {
			return { rev: current.rev, put: 0, removed: 0, changed: false, result };
		}
		try {
			const written = await convex().mutation(api.agent.liveWrite, {
				token: o.token,
				artifactId: o.artifactId,
				kind: o.kind,
				baseRev: current.rev,
				put,
				remove,
				existing: [...put.map((r) => r.id), ...remove].filter((id) => revs.has(id)),
				title: o.title
			});
			return { rev: written.rev, put: put.length, removed: remove.length, changed: true, result };
		} catch (e) {
			const raced =
				e instanceof ConvexError && (e.data as { code?: string })?.code === 'changed_while_writing';
			if (!raced || attempt >= 4) throw e;
		}
	}
}
