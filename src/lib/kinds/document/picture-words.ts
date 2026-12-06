import { m } from '#lib/paraglide/messages.js';
import type { PictureWords } from './picture-node.js';

/** What a picture in a document says, in the viewer's language. Call it while rendering. */
export const pictureWords = (): PictureWords => ({
	caption: m.picture_caption(),
	remove: m.picture_remove(),
	missing: m.err_picture_not_found()
});
