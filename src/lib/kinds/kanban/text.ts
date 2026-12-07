/** A kanban's words: its columns' names and its cards' titles. */
export function kanbanText(record: unknown): string {
	const r = record as { type?: unknown; name?: unknown; title?: unknown } | null;
	const words = r?.type === 'column' ? r.name : r?.type === 'card' ? r.title : undefined;
	return typeof words === 'string' ? words : '';
}
