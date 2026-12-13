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

/**
 * What an agent is told when its edit is refused (`changed_since_read`): what changed since its
 * read, and what to do now. Without a `note` it reads again and decides for itself; with one it
 * reads again and is given what the person who connected it asked for such a moment
 * (`account.setClash`), word for word.
 */
export function changedSinceDetail(o: {
	baseRev: number;
	names: readonly string[];
	kind: string;
	note?: string | null;
}): string {
	const changed = `Changed since rev ${o.baseRev}: ${o.names.join(', ')}.`;
	return o.note
		? `${changed} Read the ${o.kind} again. The person you work for asks: ${o.note}`
		: `${changed} Read the ${o.kind} again, then decide.`;
}
