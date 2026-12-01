/** A board's words: the text on its shapes (notes, labels, text) and its frames' names. */
export function boardText(record: unknown): string {
	const props = (record as { props?: { text?: unknown; name?: unknown } } | null)?.props;
	if (!props) return '';
	return [props.text, props.name].filter((v): v is string => typeof v === 'string').join(' ');
}
