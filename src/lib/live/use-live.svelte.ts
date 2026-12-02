import { untrack } from 'svelte';
import { useConvexClient, useQuery } from 'convex-svelte';
import { api } from '#convex/_generated/api.js';
import { codeOf, errorText } from '#lib/i18n.js';
import { ServerMirror } from '#lib/live/mirror.js';
import { usePresence } from '#lib/live/presence.svelte.js';
import { LiveSync, type LiveStore, type SyncStatus } from '#lib/live/sync.js';
import { toast } from '#lib/registry/ui/toast/index.js';

/** What a kind tells the sync about its records (src/lib/live/sync.ts). */
export type LiveRules<R extends { id: string }> = {
	store: LiveStore<R>;
	carries: (record: R) => boolean;
	read: (json: string, id: string) => R | undefined;
	waits?: (record: R) => boolean;
	/** How long changes gather before they are sent, in ms (sync.ts's default when left out). */
	delay?: number;
};

/**
 * A live artifact on a screen: its head and its records, read live, and the sync that sends
 * what the person changes. The view (a board's canvas, a sheet's grid) brings the store and the
 * rules for its records; the frame around it (live-frame.svelte) shows the states this returns.
 * Call it while the component is set up; the component is keyed by `id`.
 */
export function useLive<R extends { id: string }>(
	id: () => string,
	rules: LiveRules<R>,
	/** Runs just before the screen goes away, while changes are still sent (keep an open entry). */
	beforeLeave?: () => void
) {
	const client = useConvexClient();
	const artifactId = untrack(id);
	const head = useQuery(api.live.get, () => ({ artifactId: id() }));
	// Who else is here, and where they are writing.
	const presence = usePresence(id);

	let status = $state<SyncStatus>('saved');
	let failure = $state<string | undefined>();
	let loaded = $state(false);
	// With no connection a write is not refused, it waits. When no save has gone through for a few
	// seconds the bar says so; the write goes through by itself once the connection is back.
	// Counted from the last save that did: someone who writes without a pause always has a letter
	// on its way, and their connection is fine.
	let stalled = $state(false);
	let went = $state(0);
	$effect(() => {
		void went;
		stalled = false;
		if (status !== 'saving') return;
		const timer = setTimeout(() => (stalled = true), 5000);
		return () => clearTimeout(timer);
	});

	const sync = new LiveSync<R>({
		...rules,
		send: async (put, remove) => {
			const rev = await client.mutation(api.live.apply, { artifactId, put, remove });
			went++;
			return rev;
		},
		onStatus: (next, error) => {
			status = next;
			failure = next === 'failed' ? (codeOf(error) ?? 'unknown') : undefined;
		}
	});

	// The server's records: read whole once, then followed change by change (live.changes), so
	// a change elsewhere brings this screen the changed records only. When the screen falls too
	// far behind (live.changes says `reset`), it reads the whole artifact again.
	let contentError = $state<unknown>(undefined);
	const mirror = new ServerMirror();
	let following: { unsubscribe: () => void } | null = null;
	let disposed = false;

	async function load() {
		following?.unsubscribe();
		following = null;
		try {
			const whole = await client.query(api.live.records, { artifactId });
			if (disposed) return;
			mirror.reset(whole);
			sync.receive(mirror.state());
			loaded = true;
			contentError = undefined;
			follow(whole.rev);
		} catch (error) {
			if (!disposed) contentError = error;
		}
	}

	function follow(since: number) {
		following?.unsubscribe();
		following = client.onUpdate(
			api.live.changes,
			{ artifactId, since },
			(changes) => {
				if (disposed) return;
				if (changes.reset) {
					void load();
					return;
				}
				if (mirror.apply(changes)) sync.receive(mirror.state());
				// Follow on from here, so the next answer carries only what is new after it.
				if (changes.rev > since) {
					queueMicrotask(() => {
						if (!disposed && mirror.rev === changes.rev) follow(changes.rev);
					});
				}
			},
			(error) => {
				if (!disposed) contentError = error;
			}
		);
	}

	$effect(() => {
		void load();
		return () => {
			disposed = true;
			following?.unsubscribe();
			beforeLeave?.();
			sync.dispose();
		};
	});

	/**
	 * Changes one record for the person, also once this screen is gone: an Undo on a toast is
	 * still there after the person left the tile, and it has to do what it says. `next` is given
	 * the record as it is now (undefined when it is gone) and answers the record to keep, or
	 * undefined to leave things as they are. While the screen is there the change goes through
	 * the store like any other; after, straight to the server, and a refusal is said in a toast.
	 */
	async function change(recordId: string, next: (now: R | undefined) => R | undefined) {
		if (!disposed) {
			const record = next(rules.store.get(recordId));
			if (record) rules.store.put([record], 'user');
			return;
		}
		try {
			// What the screen was still sending when it went (the removal this takes back, often)
			// lands first, or the answer read here would be older than it.
			for (let i = 0; i < 50 && sync.pending; i++) await new Promise((r) => setTimeout(r, 100));
			const whole = await client.query(api.live.records, { artifactId });
			const stored = whole.records.find((record) => record.id === recordId);
			const record = next(stored ? rules.read(stored.json, recordId) : undefined);
			if (!record) return;
			await client.mutation(api.live.apply, {
				artifactId,
				put: [{ id: recordId, json: JSON.stringify(record) }],
				remove: []
			});
		} catch (error) {
			toast({ title: errorText(codeOf(error)), variant: 'butter' });
		}
	}

	// Closing the window with changes still on their way asks first.
	$effect(() => {
		const warn = (e: BeforeUnloadEvent) => {
			beforeLeave?.();
			if (sync.pending) e.preventDefault();
		};
		window.addEventListener('beforeunload', warn);
		return () => window.removeEventListener('beforeunload', warn);
	});

	return {
		/** The artifact's head; undefined while it loads or when it could not be read. */
		get head() {
			return head.data;
		},
		get loading() {
			return head.isLoading;
		},
		/** Why the head could not be read. */
		get error() {
			return head.error;
		},
		/** Why the records could not be read. */
		get contentError() {
			return contentError;
		},
		/** True once the records are in the store. */
		get loaded() {
			return loaded;
		},
		get status() {
			return status;
		},
		/** The error code of a refused save. */
		get failure() {
			return failure;
		},
		get stalled() {
			return stalled;
		},
		/** Sends again after a refused save. */
		retry: () => sync.retry(),
		/** Changes one record, also after this screen is gone (an Undo on a toast). */
		change,
		/** Who else is here now (`people`), and where this person is (`setAt`, `setCaret`, `setPointer`). */
		presence
	};
}

/** What the frame reads from `useLive`: everything but `change`, which is the view's own. */
export type LiveView = Omit<ReturnType<typeof useLive<{ id: string }>>, 'change'>;
