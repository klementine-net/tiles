import type { Block, Run } from './blocks.js';

/**
 * One block plus the notes anchored to it, as a flat list of text pieces: each piece carries its
 * run's formatting and the ids of the notes highlighting it. Pure; the renderer is a projection
 * of this.
 */
export type NoteLike = { id: string; start: number; end: number; createdAt: number };
/** A thread's passage, as the paper marks it: in which block, and whether it is resolved. */
export type MarkNote = NoteLike & { blockId: string; resolved?: boolean };
export type Piece = { off: number; text: string; marks: string[]; href?: string; hl: string[] };

export function segment(block: Block, notes: NoteLike[]): Piece[] {
	const len = block.text.length;
	const clamp = (n: number) => Math.max(0, Math.min(len, n));
	const runs: { start: number; end: number; run: Run }[] = [];
	let pos = 0;
	for (const r of block.runs) {
		runs.push({ start: pos, end: pos + r.text.length, run: r });
		pos += r.text.length;
	}
	const cuts = new Set<number>([0, len]);
	for (const r of runs) {
		cuts.add(r.start);
		cuts.add(r.end);
	}
	for (const n of notes) {
		cuts.add(clamp(n.start));
		cuts.add(clamp(n.end));
	}
	const points = [...cuts].sort((a, b) => a - b);
	const ordered = [...notes].sort((a, b) => a.createdAt - b.createdAt);

	const pieces: Piece[] = [];
	for (let i = 0; i < points.length - 1; i++) {
		const p = points[i];
		const next = points[i + 1];
		const run = runs.find((r) => r.start <= p && p < r.end);
		if (!run) continue;
		pieces.push({
			off: p,
			text: block.text.slice(p, next),
			marks: run.run.marks ?? [],
			href: run.run.href,
			hl: ordered
				.filter((n) => n.start < n.end && clamp(n.start) <= p && clamp(n.end) >= next)
				.map((n) => n.id)
		});
	}
	return pieces;
}
