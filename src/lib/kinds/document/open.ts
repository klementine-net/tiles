import { LIMITS } from '../../errors.ts';
import { ArtifactError } from '../../live/error.ts';
import { takePictures } from '../../pictures/markdown.ts';
import type { FileText, KindFile } from '../contract.ts';
import { markdownToBlocks } from './markdown.ts';
import { DOCUMENT_VERSION, startRecords } from './records.ts';

/**
 * A Markdown file (or plain text, read as Markdown) as a new document: every block of it, in order. A file that opens with a
 * top heading is named by it, and the heading is not repeated under the title (a document's
 * own Download writes its title that way). A file whose paragraph is longer than a block may
 * be is refused as too large, not cut.
 */
export function openDocumentFile(file: FileText): KindFile {
	const { text, pictures } = takePictures(file.text);
	const all = markdownToBlocks(text);
	const [first] = all;
	const titled = first?.type === 'heading' && first.level === 1 && first.text.trim() !== '';
	const blocks = titled ? all.slice(1) : all;
	const long = blocks.find((block) => block.text.length > LIMITS.blockText);
	if (long) {
		throw new ArtifactError(
			'artifact_too_large',
			`One paragraph has ${long.text.length} characters; a block holds ${LIMITS.blockText}.`
		);
	}
	return {
		title: titled ? first.text.trim() : undefined,
		schema: DOCUMENT_VERSION,
		records: startRecords(blocks).map((record) => ({
			id: record.id,
			json: JSON.stringify(record)
		})),
		pictures
	};
}
