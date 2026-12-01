import { untrack } from 'svelte';
import { useConvexClient, useQuery } from 'convex-svelte';
import { convexUrl } from '#lib/convex-url.js';
import { api } from '#convex/_generated/api.js';
import { PERSON_HUES, type PersonHue } from '#lib/registry/ui/avatar/index.js';
import {
	HEARTBEAT_MS,
	NOWHERE,
	PLACE_MS,
	type Caret,
	type Cells,
	type Place,
	type Pointer
} from './presence.ts';

/**
 * Someone else in the artifact now, where they are (see `Place`), and their hue (an index into
 * the person hues; `hueOf` names it).
 */
export type PresentPerson = {
	userId: string;
	name: string;
	picture?: string;
	hue: number;
} & Place;

/** A hue (an index into the person hues) by name, for `--person-<hue>-ink` and `-wash`. */
export const hueName = (hue: number): PersonHue => PERSON_HUES[hue % PERSON_HUES.length];

/** A person's hue by name. */
export const hueOf = (person: { hue: number }): PersonHue => hueName(person.hue);

/**
 * A face in a person's hue: an Avatar's `style`, its block in their wash and the initials in their
 * ink (the Avatar's own `--avatar-bg` and `--avatar-ink`). The same person is the same colour in
 * the bar, at their caret and on their notes.
 */
export const faceStyle = (hue: number) =>
	`--avatar-bg: var(--person-${hueName(hue)}-wash); --avatar-ink: var(--person-${hueName(hue)}-ink)`;

/**
 * This screen's presence in an artifact (convex/presence.ts): it says it is there every
 * `HEARTBEAT_MS`, leaves when it goes away, when the tab is hidden or closed, and comes back
 * when the tab is shown again. `people` are the others there now. `setAt`, `setCaret`,
 * `setPointer` and `setCells` say where this person is; the place goes out at most every
 * `PLACE_MS`, one send at a time, always ending with the latest (a slow line never queues old
 * places). Call it while the component is set up; the component is keyed by the artifact.
 */
export function usePresence(artifactId: () => string) {
	const client = useConvexClient();
	const id = untrack(artifactId);
	const sessionId = crypto.randomUUID();
	const list = useQuery(api.presence.list, () => ({ artifactId: artifactId() }));

	let sessionToken: string | null = null;
	let beating: ReturnType<typeof setInterval> | undefined;
	let here = false;

	async function beat() {
		try {
			sessionToken = (await client.mutation(api.presence.heartbeat, { artifactId: id, sessionId }))
				.sessionToken;
		} catch {
			// No connection, or no longer allowed: the next beat tries again; the list says the rest.
		}
	}
	function arrive() {
		if (here) return;
		here = true;
		void beat();
		beating = setInterval(beat, HEARTBEAT_MS);
	}
	function leave() {
		if (!here) return;
		here = false;
		clearInterval(beating);
		// Coming back starts nowhere (the server clears the place then); the next move says it.
		clearTimeout(waiting);
		waiting = undefined;
		place = NOWHERE;
		at = null;
		sent = JSON.stringify(NOWHERE);
		if (sessionToken) void client.mutation(api.presence.leave, { sessionToken }).catch(() => {});
	}

	// The place as this screen knows it, and as it was last sent. `at` on its own is reactive:
	// the lease follows it, and it must not re-run on every caret or pointer move.
	let place: Place = NOWHERE;
	let at = $state<string | null>(null);
	let sent = JSON.stringify(NOWHERE);
	let sending = false;
	let lastSend = 0;
	let waiting: ReturnType<typeof setTimeout> | undefined;

	function move(next: Partial<Place>) {
		place = { ...place, ...next };
		if ('at' in next) at = place.at;
		if (!here || sending || waiting !== undefined) return;
		waiting = setTimeout(send, Math.max(0, lastSend + PLACE_MS - Date.now()));
	}
	async function send() {
		waiting = undefined;
		const body = JSON.stringify(place);
		if (body === sent) return;
		sending = true;
		lastSend = Date.now();
		sent = body;
		try {
			await client.mutation(api.presence.place, { artifactId: id, place });
		} catch {
			// Refused (no longer allowed): the list says the rest; the next move tries again.
		} finally {
			sending = false;
			move({});
		}
	}

	$effect(() => {
		arrive();
		const onVisibility = () => (document.hidden ? leave() : arrive());
		// A closing page cannot wait for an answer: the beacon carries the session's token alone.
		const onHide = () => {
			if (!sessionToken) return;
			const body = JSON.stringify({
				path: 'presence:leave',
				args: { sessionToken },
				format: 'json'
			});
			navigator.sendBeacon(
				`${convexUrl()}/api/mutation`,
				new Blob([body], { type: 'application/json' })
			);
		};
		document.addEventListener('visibilitychange', onVisibility);
		window.addEventListener('pagehide', onHide);
		return () => {
			document.removeEventListener('visibilitychange', onVisibility);
			window.removeEventListener('pagehide', onHide);
			clearTimeout(waiting);
			// Another screen of this person may stay: it should not keep this one's place.
			if (sent !== JSON.stringify(NOWHERE)) {
				void client
					.mutation(api.presence.place, { artifactId: id, place: NOWHERE })
					.catch(() => {});
			}
			leave();
		};
	});

	return {
		/** The others in the artifact now; empty while the list loads or when it could not be read. */
		get people(): PresentPerson[] {
			return list.data ?? [];
		},
		/** The block this person is writing in now (as `setAt` last said), or null. */
		get at(): string | null {
			return at;
		},
		/** The block this person is writing in, or null once they paused. */
		setAt: (block: string | null) => move({ at: block }),
		/** Where this person's caret is in a document, or null. */
		setCaret: (caret: Caret | null) => move({ caret }),
		/** Where this person's pointer is on a board, or null once it left the board. */
		setPointer: (pointer: Pointer | null) => move({ pointer }),
		/** Where this person is in a sheet, or null. */
		setCells: (cells: Cells | null) => move({ cells })
	};
}
