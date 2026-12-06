import { LIMITS } from '../errors.ts';
import { ArtifactError } from '../live/error.ts';

/*
 * A picture's file, told by its bytes and never by its name or by what someone says it is: which
 * format it is and how large it is drawn. Plain code for every place that takes one: the data
 * layer (convex/pictures.ts), the sharing service, a file that is opened.
 */

/** The formats a tile keeps. A browser shows each of them, and none of them runs anything in an <img>. */
export const PICTURE_TYPES = [
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/gif',
	'image/svg+xml'
] as const;
export type PictureType = (typeof PICTURE_TYPES)[number];

export type Picture = { type: PictureType; w: number; h: number; bytes: Uint8Array<ArrayBuffer> };

/** The longest side a picture may have, in pixels: a reference writes it with five digits. */
const MAX_SIDE = 32_767;

const ascii = (b: Uint8Array, at: number, length: number) =>
	String.fromCharCode(...b.subarray(at, at + length));

/** Where a picture in SVG has no size of its own. */
const SVG_SIZE = { w: 300, h: 150 };

function svgSize(text: string): { w: number; h: number } | null {
	const root = /<svg\b[^>]*>/i.exec(text);
	// Only a comment, a declaration or a doctype may stand before the picture itself.
	if (!root || text.slice(0, root.index).replace(/<!--[\s\S]*?-->|<[?!][^>]*>|\s|\ufeff/g, '')) {
		return null;
	}
	const attribute = (name: string) =>
		new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(root[0])?.[1];
	const length = (name: string) => {
		const value = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/.exec(attribute(name) ?? '');
		return value ? Number(value[1]) : undefined;
	};
	const w = length('width');
	const h = length('height');
	const box = (attribute('viewBox') ?? '')
		.trim()
		.split(/[\s,]+/)
		.map(Number);
	const [bw, bh] = box.length === 4 && box[2] > 0 && box[3] > 0 ? [box[2], box[3]] : [];
	if (w && h) return { w, h };
	if (bw && bh) return w ? { w, h: (w * bh) / bw } : h ? { w: (h * bw) / bh, h } : { w: bw, h: bh };
	return SVG_SIZE;
}

type Segment = { marker: number; from: number; to: number };

/** A JPEG's segments up to where the picture itself begins. */
function jpegSegments(b: Uint8Array): Segment[] {
	const out: Segment[] = [];
	let at = 2;
	while (at + 4 <= b.length && b[at] === 0xff) {
		const marker = b[at + 1];
		// A fill byte, or a marker without a length.
		if (marker === 0xff) {
			at++;
			continue;
		}
		const to = at + 2 + ((b[at + 2] << 8) | b[at + 3]);
		if (marker === 0xda || to > b.length) break;
		out.push({ marker, from: at, to });
		at = to;
	}
	return out;
}

const isExif = (b: Uint8Array, s: Segment) =>
	s.marker === 0xe1 && ascii(b, s.from + 4, 6) === 'Exif\0\0';

/** How a photo is turned (1 to 8, as EXIF counts), so it is shown upright. */
function orientation(b: Uint8Array, s: Segment): number {
	const v = new DataView(b.buffer, b.byteOffset + s.from + 10, s.to - s.from - 10);
	try {
		const little = v.getUint16(0) === 0x4949;
		const at = v.getUint32(4, little);
		for (let i = 0; i < v.getUint16(at, little); i++) {
			const entry = at + 2 + i * 12;
			if (v.getUint16(entry, little) === 0x0112) {
				const value = v.getUint16(entry + 8, little);
				return value >= 1 && value <= 8 ? value : 1;
			}
		}
	} catch {
		// Cut short: as if it said nothing.
	}
	return 1;
}

/** An EXIF segment that says how the photo is turned and nothing else. */
const turned = (value: number) =>
	new Uint8Array([
		...[0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00],
		...[0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01],
		...[0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, value, 0x00, 0x00],
		...[0x00, 0x00, 0x00, 0x00]
	]);

/**
 * A JPEG without what cameras and programs write beside the picture: where and when it was
 * taken, with what, by whom. How it is turned stays, or it would lie on its side.
 */
function jpeg(b: Uint8Array): Picture | null {
	const segments = jpegSegments(b);
	const frame = segments.find(
		({ marker: m }) => m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc
	);
	if (!frame) return null;
	const h = (b[frame.from + 5] << 8) | b[frame.from + 6];
	const w = (b[frame.from + 7] << 8) | b[frame.from + 8];
	const exif = segments.find((s) => isExif(b, s));
	const turn = exif ? orientation(b, exif) : 1;
	// APP1 (EXIF, XMP), APP13 (what picture programs add) and comments.
	const drop = new Set(segments.filter(({ marker: m }) => m === 0xe1 || m === 0xed || m === 0xfe));
	const parts: Uint8Array[] = [b.subarray(0, 2)];
	if (turn !== 1) parts.push(turned(turn));
	let at = 2;
	for (const s of segments) {
		if (drop.has(s)) parts.push(b.subarray(at, s.from));
		else parts.push(b.subarray(at, s.to));
		at = s.to;
	}
	parts.push(b.subarray(at));
	const bytes = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
	let end = 0;
	for (const part of parts) {
		bytes.set(part, end);
		end += part.length;
	}
	// Turned by a quarter, it is as wide as it was high.
	return { type: 'image/jpeg', ...(turn >= 5 ? { w: h, h: w } : { w, h }), bytes };
}

function webpSize(b: Uint8Array): { w: number; h: number } | null {
	const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
	switch (ascii(b, 12, 4)) {
		case 'VP8 ':
			return { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
		case 'VP8L': {
			const bits = v.getUint32(21, true);
			return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
		}
		case 'VP8X': {
			const three = (at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
			return { w: three(24) + 1, h: three(27) + 1 };
		}
	}
	return null;
}

function read(b: Uint8Array): Picture | null {
	const as = (type: PictureType, size: { w: number; h: number } | null): Picture | null =>
		size && { type, ...size, bytes: new Uint8Array(b) };
	const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
	if (b.length >= 24 && v.getUint32(0) === 0x89504e47 && ascii(b, 12, 4) === 'IHDR') {
		return as('image/png', { w: v.getUint32(16), h: v.getUint32(20) });
	}
	if (b.length >= 10 && /^GIF8[79]a$/.test(ascii(b, 0, 6))) {
		return as('image/gif', { w: v.getUint16(6, true), h: v.getUint16(8, true) });
	}
	if (b.length >= 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
		return as('image/webp', webpSize(b));
	}
	if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) return jpeg(b);
	try {
		return as('image/svg+xml', svgSize(new TextDecoder('utf-8', { fatal: true }).decode(b)));
	} catch {
		return null;
	}
}

/**
 * A file as the picture it is: its format, its size in whole pixels, and its bytes as they are
 * kept (a photo without where it was taken). Throws `picture_too_large` for one that is too many
 * bytes, `picture_invalid` for anything that is no picture a tile keeps.
 */
export function readPicture(bytes: Uint8Array): Picture {
	if (bytes.length > LIMITS.pictureBytes) {
		throw new ArtifactError(
			'picture_too_large',
			`A picture has ${LIMITS.pictureBytes} bytes at most; this one has ${bytes.length}.`
		);
	}
	const picture = read(bytes);
	const side = (value: number) => Math.max(1, Math.round(value));
	if (!picture || !(picture.w > 0 && picture.h > 0) || Math.max(picture.w, picture.h) > MAX_SIDE) {
		throw new ArtifactError('picture_invalid', 'A picture is a PNG, JPEG, WebP, GIF or SVG file.');
	}
	return { ...picture, w: side(picture.w), h: side(picture.h) };
}

// ── As text ────────────────────────────────────────────────────────────────────────────────

/** Bytes as base64, a piece at a time: one call takes only so many arguments. */
export function toBase64(bytes: Uint8Array): string {
	let text = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(text);
}

/** Base64 as bytes; null for anything else. */
export function fromBase64(text: string): Uint8Array | null {
	try {
		return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
	} catch {
		return null;
	}
}

/** A picture as an address that holds the file itself. */
export const dataUrl = (type: string, bytes: Uint8Array) =>
	`data:${type};base64,${toBase64(bytes)}`;

/** The picture inside such an address, read like any file. Throws as `readPicture` does. */
export function readDataUrl(url: string): Picture {
	const match = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=]+)$/i.exec(url);
	const bytes = match && fromBase64(match[1]);
	if (!bytes) throw new ArtifactError('picture_invalid', 'A picture in a file is base64.');
	return readPicture(bytes);
}
