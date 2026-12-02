/**
 * A dashboard's words: each card's title and a text card's text. A card that reads a sheet
 * brings no words of its own (the sheet is found by them), and a query's SQL is not what
 * anyone searches for.
 */
export function dashboardText(record: unknown): string {
	const card = record as {
		type?: unknown;
		title?: unknown;
		text?: unknown;
	} | null;
	if (card?.type !== 'card') return '';
	const words: string[] = [];
	if (typeof card.title === 'string') words.push(card.title);
	if (typeof card.text === 'string') words.push(card.text);
	return words.join(' ').slice(0, 4000);
}
