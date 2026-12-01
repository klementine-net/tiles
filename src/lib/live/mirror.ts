import type { ServerRecord, ServerState } from './sync.ts';

/*
 * The server's records of one live artifact as this screen knows them: read whole once, then
 * kept up to date from what changed (live.changes), so a change elsewhere sends this screen the
 * changed records only, not the whole artifact.
 */

/** What `live.changes` answers. */
export type Changes =
	| { reset: true; rev: number }
	| { reset: false; rev: number; changed: ServerRecord[]; removed: string[] };

export class ServerMirror {
	#records = new Map<string, ServerRecord>();
	/** The `rev` this screen has seen up to; -1 before the first read. */
	rev = -1;

	/** The whole artifact, read at once: what is known is replaced. */
	reset(state: ServerState) {
		this.#records = new Map(state.records.map((r) => [r.id, r]));
		this.rev = state.rev;
	}

	/**
	 * Takes what changed. A record is only replaced by a newer version of itself, so an answer
	 * that arrives late changes nothing it should not. Returns true when anything changed.
	 */
	apply(changes: Extract<Changes, { reset: false }>): boolean {
		let changed = false;
		for (const record of changes.changed) {
			const known = this.#records.get(record.id);
			if (known && known.rev >= record.rev) continue;
			this.#records.set(record.id, record);
			changed = true;
		}
		for (const id of changes.removed) if (this.#records.delete(id)) changed = true;
		if (changes.rev > this.rev) {
			this.rev = changes.rev;
			changed = true;
		}
		return changed;
	}

	/** The artifact as the server has it, for the sync to work with. */
	state(): ServerState {
		return { rev: this.rev, records: [...this.#records.values()] };
	}
}
