/*
 * A picture a person adds, made ready in their browser: no larger than a screen shows, and
 * written anew, which leaves out what the camera put into the file (where it was taken).
 * Browser only.
 */

/** The longest side a picture is kept at, in pixels. */
const SIDE = 2000;
/** Near enough to the original that nobody sees the difference, and a tenth of its size. */
const QUALITY = 0.9;

const encode = (canvas: HTMLCanvasElement, type: string) =>
	new Promise<Blob | null>((done) => canvas.toBlob(done, type, QUALITY));

/**
 * The file as it is sent. A drawing (SVG) and what may move (GIF) stay as they are; a file this
 * browser cannot read goes as it is too, and the data layer says what is wrong with it.
 */
export async function preparePicture(file: Blob): Promise<ArrayBuffer> {
	const asItIs = () => file.arrayBuffer();
	if (file.type === 'image/svg+xml' || file.type === 'image/gif') return asItIs();
	let image: ImageBitmap;
	try {
		image = await createImageBitmap(file);
	} catch {
		return asItIs();
	}
	const scale = Math.min(1, SIDE / Math.max(image.width, image.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(image.width * scale));
	canvas.height = Math.max(1, Math.round(image.height * scale));
	const context = canvas.getContext('2d');
	if (!context) return asItIs();
	context.imageSmoothingQuality = 'high';
	context.drawImage(image, 0, 0, canvas.width, canvas.height);
	image.close();
	// A browser that cannot write WebP answers with a PNG: right for a drawing, large for a photo.
	let written = await encode(canvas, 'image/webp');
	if (written?.type !== 'image/webp' && file.type === 'image/jpeg') {
		written = await encode(canvas, 'image/jpeg');
	}
	return written ? written.arrayBuffer() : asItIs();
}
