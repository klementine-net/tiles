import { ArtifactError } from '../../live/error.ts';
import { takePictures } from '../../pictures/markdown.ts';
import type { FileText, KindFile } from '../contract.ts';
import { DECK_ENDING, parseDeckFile } from './deck.ts';
import { SLIDES_LIMITS, SLIDES_VERSION } from './model.ts';
import { startRecords } from './ops.ts';

/**
 * A file as a new deck. Only a deck's own file is one (`Name.slides.md`): any other Markdown
 * is a document's. A file with no slide in it starts a deck with one empty slide, as a new deck
 * a person starts has.
 */
export function openSlidesFile(file: FileText): KindFile | null {
	if (!file.name.toLowerCase().endsWith(DECK_ENDING)) return null;
	const { text, pictures } = takePictures(file.text);
	const { title, slides } = parseDeckFile(text);
	if (slides.some((slide) => slide.text.length > SLIDES_LIMITS.text)) {
		throw new ArtifactError(
			'artifact_too_large',
			`A slide holds at most ${SLIDES_LIMITS.text} characters; one in this file has more.`
		);
	}
	if (slides.some((slide) => (slide.notes?.length ?? 0) > SLIDES_LIMITS.notes)) {
		throw new ArtifactError(
			'artifact_too_large',
			`A slide's notes hold at most ${SLIDES_LIMITS.notes} characters; one in this file has more.`
		);
	}
	const records = startRecords(slides.length > 0 ? slides : [{ text: '' }]);
	return {
		title,
		schema: SLIDES_VERSION,
		records: records.map((record) => ({ id: record.id, json: JSON.stringify(record) })),
		pictures
	};
}
