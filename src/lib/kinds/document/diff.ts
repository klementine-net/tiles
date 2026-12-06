import type { Block } from './blocks.ts';
import {
	newBlockId,
	ordersBetween,
	recordOf,
	type BlockRecord,
	type PlacedBlock
} from './records.ts';

/*
 * What changes when a document's blocks are replaced by new ones (an agent's whole-document
 * push, a person's Markdown field): the fewest records to write, keeping every block's id where
 * it can, so notes stay on their passages and nobody else's paragraph is touched.
 *
 * Blocks that are the same in both keep their id and are not written. Between two of those,
 * changed blocks are paired with the old ones in the same stretch, in order: a pair keeps the
 * old id and place and takes the new content (the note on a reworded paragraph stays with it).
 * What is left over is new (a fresh id, a place between its neighbours) or gone.
 */

/** What a block looks like, without its id: two blocks with the same signature are the same. */
const signature = (b: Block) =>
	JSON.stringify([
		b.type,
		b.level ?? null,
		b.ordered ?? null,
		b.lang ?? null,
		b.picture ?? null,
		b.runs
	]);

/** Index pairs (i in a, j in b) of a longest common subsequence of equal signatures. */
function commonPairs(a: string[], b: string[]): [number, number][] {
	// Same start and same end need no table.
	let head = 0;
	while (head < a.length && head < b.length && a[head] === b[head]) head++;
	let tail = 0;
	while (
		tail < a.length - head &&
		tail < b.length - head &&
		a[a.length - 1 - tail] === b[b.length - 1 - tail]
	) {
		tail++;
	}
	const pairs: [number, number][] = [];
	for (let k = 0; k < head; k++) pairs.push([k, k]);
	const am = a.slice(head, a.length - tail);
	const bm = b.slice(head, b.length - tail);
	const n = am.length;
	const m = bm.length;
	if (n > 0 && m > 0) {
		// lengths[i][j]: the longest common subsequence of am[i..] and bm[j..].
		const lengths = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
		for (let i = n - 1; i >= 0; i--) {
			for (let j = m - 1; j >= 0; j--) {
				lengths[i][j] =
					am[i] === bm[j]
						? lengths[i + 1][j + 1] + 1
						: Math.max(lengths[i + 1][j], lengths[i][j + 1]);
			}
		}
		let i = 0;
		let j = 0;
		while (i < n && j < m) {
			if (am[i] === bm[j]) {
				pairs.push([head + i, head + j]);
				i++;
				j++;
			} else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
			else j++;
		}
	}
	for (let k = tail; k > 0; k--) pairs.push([a.length - k, b.length - k]);
	return pairs;
}

export type BlockDiff = {
	/** Records to write: changed blocks under their old id and place, new blocks under new ones. */
	put: BlockRecord[];
	/** Ids of blocks that are gone. */
	remove: string[];
	/** The new blocks' ids in reading order (kept ids and new ones). */
	ids: string[];
};

/**
 * The records that turn `current` (in reading order, with their places) into `next` (ids are
 * ignored: they are worked out here). `makeId` gives new blocks their ids (tests pass their own).
 */
export function diffBlocks(
	current: PlacedBlock[],
	next: Block[],
	makeId: () => string = newBlockId
): BlockDiff {
	const pairs = commonPairs(current.map(signature), next.map(signature));
	/** For each new block: the old block it continues (same, or changed in place), if any. */
	const kept: (PlacedBlock | undefined)[] = new Array(next.length);
	const changed = new Set<number>();
	const removed: string[] = [];

	// Walk the stretches between equal blocks; pair what differs inside each, in order.
	let ai = 0;
	let bj = 0;
	for (const [pi, pj] of [...pairs, [current.length, next.length] as [number, number]]) {
		const olds = current.slice(ai, pi);
		const news = next.slice(bj, pj);
		const paired = Math.min(olds.length, news.length);
		for (let k = 0; k < paired; k++) {
			kept[bj + k] = olds[k];
			changed.add(bj + k);
		}
		for (let k = paired; k < olds.length; k++) removed.push(olds[k].id);
		if (pi < current.length) kept[pj] = current[pi];
		ai = pi + 1;
		bj = pj + 1;
	}

	const placed = placeBlocks(next, kept, changed, makeId);
	return { put: placed.put, remove: removed, ids: placed.ids };
}

/**
 * The records for a new reading order: `next` are the blocks; `kept[k]` is the old block the
 * k-th one continues (it keeps that id and place, and is written only when `changed` has k);
 * the others are new and get an id and a place between their neighbours. Kept places rise in
 * reading order unless two writers made the same key; then every block gets a new place (rare,
 * and still one write).
 */
export function placeBlocks(
	next: Block[],
	kept: (PlacedBlock | undefined)[],
	changed: Set<number>,
	makeId: () => string = newBlockId,
	/** New blocks keep the id they carry (the editor gives its own); otherwise they get one. */
	keepIds = false
): { put: BlockRecord[]; ids: string[] } {
	const idFor = (k: number) => kept[k]?.id ?? (keepIds && next[k].id ? next[k].id : makeId());
	const keptOrders = kept.filter((k): k is PlacedBlock => !!k).map((k) => k.order);
	const rising = keptOrders.every((order, k) => k === 0 || keptOrders[k - 1] < order);
	const put: BlockRecord[] = [];
	const ids: string[] = [];
	if (!rising) {
		const orders = ordersBetween(undefined, undefined, next.length);
		next.forEach((block, k) => {
			const id = idFor(k);
			ids.push(id);
			put.push(recordOf({ ...block, id }, orders[k]));
		});
		return { put, ids };
	}

	let below: string | undefined;
	let k = 0;
	while (k < next.length) {
		const old = kept[k];
		if (old) {
			ids.push(old.id);
			if (changed.has(k)) put.push(recordOf({ ...next[k], id: old.id }, old.order));
			below = old.order;
			k++;
			continue;
		}
		// A stretch of new blocks: places between the kept blocks around it.
		let end = k;
		while (end < next.length && !kept[end]) end++;
		const above = kept[end]?.order;
		const orders = ordersBetween(below, above, end - k);
		for (let n = k; n < end; n++) {
			const id = idFor(n);
			ids.push(id);
			put.push(recordOf({ ...next[n], id }, orders[n - k]));
		}
		below = orders[orders.length - 1];
		k = end;
	}
	return { put, ids };
}
