/*
 * Keeps one browser's copy of a live artifact (a board, a sheet) in step with the server. The
 * rule is last write wins per record:
 *
 * - What the person changes here is collected and sent in small batches, one at a time.
 * - What arrives from the server (other people, agents) is put into the store as a remote
 *   change, except for records this browser is still sending: those stay as the person has them
 *   until the server has taken them, so nothing jumps back under the pointer.
 *
 * No Svelte and no Convex in here: the page hands in how to send and tells it what arrived, and
 * the tests drive two of these against one made-up server (tests/board.test.ts).
 */

export type LiveDiff<R> = {
	added: Record<string, R>;
	/** `[from, to]` for every record that changed. */
	updated: Record<string, [R, R]>;
	removed: Record<string, R>;
};

/** Who made a change: this screen's user, or someone else through the sync. */
export type ChangeSource = 'user' | 'remote';

/** The store a live artifact lives in on a screen (the whiteboard engine's Store is one). */
export interface LiveStore<R extends { id: string }> {
	get(id: string): R | undefined;
	has(id: string): boolean;
	snapshot(): R[];
	put(records: R[], source?: ChangeSource): void;
	remove(ids: string[], source?: ChangeSource): void;
	transact(fn: () => void, source?: ChangeSource): void;
	listen(listener: (diff: LiveDiff<R>, source: ChangeSource) => void): () => void;
}

export type ServerRecord = { id: string; json: string; rev: number };
export type ServerState = { rev: number; records: ServerRecord[] };
export type RecordInput = { id: string; json: string };

/** Sends one batch; resolves with the artifact's `rev` after it. */
export type Send = (put: RecordInput[], remove: string[]) => Promise<number>;

export type SyncStatus = 'saved' | 'saving' | 'failed';

export type LiveSyncOptions<R extends { id: string }> = {
	store: LiveStore<R>;
	send: Send;
	/** True for a record the server keeps (a board's shapes; not what a screen makes for itself). */
	carries: (record: R) => boolean;
	/** A record that arrived, read and checked; undefined for one this screen cannot show. */
	read: (json: string, id: string) => R | undefined;
	/** True for a record that is not ready to send yet (a pen stroke still being drawn). */
	waits?: (record: R) => boolean;
	onStatus?: (status: SyncStatus, error?: unknown) => void;
	/** How many records one batch holds. */
	batch?: number;
	/** How long changes gather before they are sent, in ms. */
	delay?: number;
	/** Runs `fn` after `ms`; the tests pass their own. */
	schedule?: (fn: () => void, ms: number) => void;
};

type Change = 'put' | 'remove';

export class LiveSync<R extends { id: string }> {
	#o: LiveSyncOptions<R> & {
		batch: number;
		delay: number;
		schedule: (fn: () => void, ms: number) => void;
	};
	/** Changed here and not sent yet. */
	#dirty = new Map<string, Change>();
	/** On their way to the server. */
	#inflight: Map<string, Change> | null = null;
	/** Taken by the server at this `rev`; kept as they are until a server state reaches it. */
	#acked = new Map<string, number>();
	/** The `rev` of the server's version that the store holds, per record. */
	#seen = new Map<string, number>();
	#server: ServerState | null = null;
	#scheduled = false;
	/** Goes up with every change made here; tells a failed send whether something changed meanwhile. */
	#changes = 0;
	#status: SyncStatus = 'saved';
	#stop: () => void;
	#disposed = false;

	constructor(options: LiveSyncOptions<R>) {
		this.#o = {
			batch: 200,
			delay: 60,
			schedule: (fn, ms) => void setTimeout(fn, ms),
			...options
		};
		this.#stop = this.#o.store.listen((diff, source) => {
			if (source === 'user') this.#local(diff);
		});
	}

	get status(): SyncStatus {
		return this.#status;
	}

	/** True while a change made here has not reached the server. */
	get pending(): boolean {
		return this.#dirty.size > 0 || this.#inflight !== null;
	}

	/** The server's latest state arrived. */
	receive(state: ServerState) {
		if (this.#disposed) return;
		this.#server = state;
		this.#reconcile();
	}

	/** Sends again after a failure. */
	retry() {
		void this.#flush();
	}

	/**
	 * The page is going away: stop listening and stop taking the server's state, but send what
	 * the person changed and has not been sent yet. Leaving must not cost the last change.
	 */
	dispose() {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#stop();
		void this.#flush();
	}

	#setStatus(status: SyncStatus, error?: unknown) {
		// Nobody is looking any more.
		if (this.#disposed) return;
		if (this.#status === status && status !== 'failed') return;
		this.#status = status;
		this.#o.onStatus?.(status, error);
	}

	#local(diff: LiveDiff<R>) {
		const written = [...Object.values(diff.added), ...Object.values(diff.updated).map((u) => u[1])];
		for (const record of written) {
			if (this.#o.carries(record)) this.#dirty.set(record.id, 'put');
		}
		for (const record of Object.values(diff.removed)) {
			if (this.#o.carries(record)) this.#dirty.set(record.id, 'remove');
		}
		if (this.#dirty.size === 0) return;
		this.#changes++;
		this.#setStatus('saving');
		this.#plan();
	}

	#plan() {
		if (this.#scheduled || this.#disposed) return;
		this.#scheduled = true;
		this.#o.schedule(() => {
			this.#scheduled = false;
			void this.#flush();
		}, this.#o.delay);
	}

	/**
	 * A record that waits (a stroke the pen has not lifted from) is held back: it changes with
	 * every move. Once the page is going away there is no later, so it is sent as far as it got.
	 */
	#waits(record: R | undefined): boolean {
		if (this.#disposed || !record) return false;
		return this.#o.waits?.(record) ?? false;
	}

	async #flush() {
		if (this.#inflight) return;
		const sending = new Map<string, Change>();
		const put: RecordInput[] = [];
		const remove: string[] = [];
		for (const [id, change] of this.#dirty) {
			if (sending.size >= this.#o.batch) break;
			const record = this.#o.store.get(id);
			if (change === 'put' && this.#waits(record)) continue;
			// A record that is gone by now is a removal, whatever was noted first.
			if (change === 'put' && record) put.push({ id, json: JSON.stringify(record) });
			else remove.push(id);
			sending.set(id, record && change === 'put' ? 'put' : 'remove');
		}
		if (sending.size === 0) {
			if (this.#dirty.size === 0) this.#setStatus('saved');
			return;
		}
		for (const id of sending.keys()) this.#dirty.delete(id);
		this.#inflight = sending;
		const changesAtStart = this.#changes;
		this.#setStatus('saving');
		try {
			const rev = await this.#o.send(put, remove);
			this.#inflight = null;
			for (const [id, change] of sending) {
				this.#acked.set(id, rev);
				if (change === 'put') this.#seen.set(id, rev);
				else this.#seen.delete(id);
			}
		} catch (error) {
			this.#inflight = null;
			// What changed again in the meantime stays as noted; the rest goes back in line.
			for (const [id, change] of sending) if (!this.#dirty.has(id)) this.#dirty.set(id, change);
			// The person changed something while this was on its way (took back what was
			// refused, perhaps): what is to send is no longer what failed, so it goes again.
			if (this.#changes !== changesAtStart && !this.#disposed) {
				this.#plan();
				return;
			}
			this.#setStatus('failed', error);
			return;
		}
		if (this.#disposed) {
			// Going away: no state to take in, only the rest to send.
			if (this.#dirty.size > 0) void this.#flush();
			return;
		}
		this.#reconcile();
		if (this.#dirty.size > 0) {
			// Only waiting records left: nothing to send until one of them changes.
			const waiting = [...this.#dirty].every(
				([id, change]) => change === 'put' && this.#waits(this.#o.store.get(id))
			);
			if (waiting) this.#setStatus('saved');
			else void this.#flush();
		} else {
			this.#setStatus('saved');
		}
	}

	#held(id: string): boolean {
		return this.#dirty.has(id) || !!this.#inflight?.has(id) || this.#acked.has(id);
	}

	#reconcile() {
		const state = this.#server;
		if (!state) return;
		// A write the server state has caught up with is no longer ours to hold.
		for (const [id, rev] of this.#acked) if (rev <= state.rev) this.#acked.delete(id);

		const onServer = new Set<string>();
		const put: R[] = [];
		for (const row of state.records) {
			onServer.add(row.id);
			if (this.#held(row.id)) continue;
			if (this.#seen.get(row.id) === row.rev && this.#o.store.has(row.id)) continue;
			const record = this.#o.read(row.json, row.id);
			if (!record) continue;
			put.push(record);
			this.#seen.set(row.id, row.rev);
		}
		const remove: string[] = [];
		for (const record of this.#o.store.snapshot()) {
			if (!this.#o.carries(record) || onServer.has(record.id) || this.#held(record.id)) continue;
			// Only what the server once had can be gone from it. A record that never left this
			// browser (one the screen made for itself) is not the server's to remove.
			if (!this.#seen.has(record.id)) continue;
			remove.push(record.id);
			this.#seen.delete(record.id);
		}
		if (put.length === 0 && remove.length === 0) return;
		this.#o.store.transact(() => {
			this.#o.store.remove(remove, 'remote');
			this.#o.store.put(put, 'remote');
		}, 'remote');
	}
}
