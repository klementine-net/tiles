/**
 * The records an edit would write over although they changed after `baseRev`, the artifact
 * revision the agent last read. Not only the records the agent named: on a board, removing a
 * frame removes what is in it, and removing a shape rewrites the arrows attached to it. `revs`
 * is each record's revision before the edit; a record the edit adds has none.
 */
export function changedSince(
	written: { put: readonly { id: string }[]; remove: readonly string[] },
	revs: ReadonlyMap<string, number>,
	baseRev: number
): string[] {
	const ids = [...written.put.map((record) => record.id), ...written.remove];
	return ids.filter((id) => (revs.get(id) ?? 0) > baseRev);
}
