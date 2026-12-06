/**
 * Comments as threads: each first comment with its replies (oldest first), in the order given.
 * A reply whose root is missing is dropped.
 */
export type ThreadNote = { id: string; parentId?: string; createdAt: number };
export type Thread<T extends ThreadNote> = {
	root: T;
	replies: T[];
	/** Its passage is no longer in the document (anchors.ts); it keeps the words it quoted. */
	detached?: boolean;
};

export function threadsOf<T extends ThreadNote>(notes: T[]): Thread<T>[] {
	const threads = new Map<string, Thread<T>>();
	for (const n of notes) if (!n.parentId) threads.set(n.id, { root: n, replies: [] });
	for (const n of notes) {
		if (!n.parentId) continue;
		threads.get(n.parentId)?.replies.push(n);
	}
	for (const t of threads.values()) t.replies.sort((a, b) => a.createdAt - b.createdAt);
	return [...threads.values()];
}
