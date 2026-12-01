/**
 * A dashboard's words: each card's title, a text card's text, and the words in a table the card
 * keeps itself (its column names and row names; numbers are not something anyone searches for).
 * A card that reads a sheet brings no words of its own: the sheet is found by them.
 */
export function dashboardText(record: unknown): string {
	const card = record as {
		type?: unknown;
		title?: unknown;
		text?: unknown;
		data?: { rows?: unknown };
	} | null;
	if (card?.type !== 'card') return '';
	const words: string[] = [];
	if (typeof card.title === 'string') words.push(card.title);
	if (typeof card.text === 'string') words.push(card.text);
	if (Array.isArray(card.data?.rows)) {
		for (const row of card.data.rows) {
			if (!Array.isArray(row)) continue;
			for (const cell of row) if (typeof cell === 'string') words.push(cell);
		}
	}
	return words.join(' ').slice(0, 4000);
}
