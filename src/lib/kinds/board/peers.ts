import type { Editor, Peer } from '@klementine/svelte-draw/core';
import { PLACE_MS } from '../../live/presence.ts';

type Point = { x: number; y: number };
type Shown = { peer: Peer; from: Point; to: Point; start: number };

const along = (s: Shown, now: number): Point => {
	const t = Math.min(1, Math.max(0, (now - s.start) / PLACE_MS));
	return { x: s.from.x + (s.to.x - s.from.x) * t, y: s.from.y + (s.to.y - s.from.y) * t };
};

/**
 * The others' pointers on a board, for the engine to draw (`editor.peers`). A pointer's place
 * arrives every `PLACE_MS` or so; the cursor glides there over that time instead of jumping. A
 * new pointer appears where it is; with reduced motion, or without frames (a hidden tab), each
 * one lands at once. Nothing is drawn again when nothing changed.
 */
export function glidingPeers(editor: Editor) {
	const shown = new Map<string, Shown>();
	let last = '';
	let frame = 0;
	let landing: ReturnType<typeof setTimeout> | undefined;
	const still = () =>
		typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	function draw(now: number) {
		let moving = false;
		editor.peers.set(
			[...shown.values()].map((s) => {
				if (now - s.start < PLACE_MS) moving = true;
				return { ...s.peer, cursor: along(s, now) };
			})
		);
		frame = moving ? requestAnimationFrame(draw) : 0;
	}

	return {
		/** The pointers as they are now, by person. */
		set(peers: Peer[]) {
			const key = JSON.stringify(peers);
			if (key === last) return;
			last = key;
			const now = performance.now();
			const glide = !still();
			const ids = new Set(peers.map((p) => p.id));
			for (const id of shown.keys()) if (!ids.has(id)) shown.delete(id);
			for (const peer of peers) {
				const was = shown.get(peer.id);
				const from =
					was && glide && was.peer.pageId === peer.pageId ? along(was, now) : peer.cursor;
				shown.set(peer.id, { peer, from, to: peer.cursor, start: now });
			}
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(draw);
			// Frames may not come (a hidden tab): the pointers land anyway.
			clearTimeout(landing);
			landing = setTimeout(() => {
				cancelAnimationFrame(frame);
				draw(performance.now() + PLACE_MS);
			}, PLACE_MS + 50);
		},
		/** Takes every pointer off the board. */
		stop() {
			cancelAnimationFrame(frame);
			clearTimeout(landing);
			shown.clear();
			editor.peers.set([]);
		}
	};
}
