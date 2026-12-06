/*
 * The app's icon for every system, made from its two drawings in src-tauri/icons/:
 *
 *   icon.svg        the icon from 48 px up
 *   icon-small.svg  the icon at 16 to 32 px, drawn on a 16-pixel grid
 *
 * Writes, beside them: the PNGs a Linux package installs (and the window's own icon),
 * icon.ico for Windows, icon.icns for macOS; static/favicon.svg, a copy of the small
 * drawing; and src-tauri/fallback/icon.svg, a copy of the full one for the page the window
 * shows while the app starts. Never edit those by hand: change a drawing, then run
 *
 *   node scripts/icons.mjs
 *
 * Chrome draws them (Playwright, as the browser tests use it), each size straight from the
 * vector, so nothing is scaled from a bigger picture.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const icons = join(root, 'src-tauri', 'icons');
const full = readFileSync(join(icons, 'icon.svg'), 'utf8');
const small = readFileSync(join(icons, 'icon-small.svg'), 'utf8');
/** Up to 32 px the small drawing, above it the full one. */
const drawing = (size) => (size <= 32 ? small : full);

// ── Drawing ────────────────────────────────────────────────────────────────────────────────

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
/** One size, as a PNG file's bytes and as plain RGBA rows from the top. */
async function draw(size) {
	const out = await page.evaluate(
		async ({ svg, size }) => {
			const image = new Image();
			image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
			await image.decode();
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = size;
			const context = canvas.getContext('2d');
			context.drawImage(image, 0, 0, size, size);
			return {
				png: canvas.toDataURL('image/png').split(',')[1],
				rgba: Array.from(context.getImageData(0, 0, size, size).data)
			};
		},
		{ svg: drawing(size), size }
	);
	return { size, png: Buffer.from(out.png, 'base64'), rgba: Buffer.from(out.rgba) };
}
const drawn = new Map();
for (const size of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) drawn.set(size, await draw(size));
await browser.close();
const at = (size) => drawn.get(size);

// ── Linux: PNGs by size (a package installs each into the icon theme) ──────────────────────

const PNGS = {
	'16x16.png': 16,
	'32x32.png': 32,
	'48x48.png': 48,
	'64x64.png': 64,
	'128x128.png': 128,
	'128x128@2x.png': 256,
	'icon.png': 512
};
for (const [name, size] of Object.entries(PNGS)) writeFileSync(join(icons, name), at(size).png);

// ── Windows: icon.ico ──────────────────────────────────────────────────────────────────────

/**
 * One picture of an .ico as Windows has always read it: a 32-bit bitmap, rows from the
 * bottom, blue first, followed by a 1-bit mask (set where the pixel is clear).
 */
function icoBitmap({ size, rgba }) {
	const header = Buffer.alloc(40);
	header.writeUInt32LE(40, 0);
	header.writeInt32LE(size, 4);
	header.writeInt32LE(size * 2, 8); // the picture and its mask
	header.writeUInt16LE(1, 12);
	header.writeUInt16LE(32, 14);
	const pixels = Buffer.alloc(size * size * 4);
	const maskRow = Math.ceil(size / 32) * 4;
	const mask = Buffer.alloc(maskRow * size);
	for (let y = 0; y < size; y++) {
		const to = size - 1 - y;
		for (let x = 0; x < size; x++) {
			const from = (y * size + x) * 4;
			const into = (to * size + x) * 4;
			pixels[into] = rgba[from + 2];
			pixels[into + 1] = rgba[from + 1];
			pixels[into + 2] = rgba[from];
			pixels[into + 3] = rgba[from + 3];
			if (rgba[from + 3] === 0) mask[to * maskRow + (x >> 3)] |= 0x80 >> (x & 7);
		}
	}
	return Buffer.concat([header, pixels, mask]);
}
// Bitmaps up to 64 px; the 256 px picture as a PNG, which is how that size is kept.
const icoPictures = [16, 24, 32, 48, 64].map((size) => ({ size, data: icoBitmap(at(size)) }));
icoPictures.push({ size: 256, data: at(256).png });
const icoHead = Buffer.alloc(6 + 16 * icoPictures.length);
icoHead.writeUInt16LE(1, 2);
icoHead.writeUInt16LE(icoPictures.length, 4);
let offset = icoHead.length;
icoPictures.forEach(({ size, data }, i) => {
	const entry = 6 + 16 * i;
	icoHead[entry] = size === 256 ? 0 : size;
	icoHead[entry + 1] = size === 256 ? 0 : size;
	icoHead.writeUInt16LE(1, entry + 4);
	icoHead.writeUInt16LE(32, entry + 6);
	icoHead.writeUInt32LE(data.length, entry + 8);
	icoHead.writeUInt32LE(offset, entry + 12);
	offset += data.length;
});
writeFileSync(join(icons, 'icon.ico'), Buffer.concat([icoHead, ...icoPictures.map((p) => p.data)]));

// ── macOS: icon.icns ───────────────────────────────────────────────────────────────────────

/** One colour of a picture in the old icons' packing, written as plain runs of up to 128. */
function packed(rgba, channel) {
	const parts = [];
	const count = rgba.length / 4;
	for (let start = 0; start < count; start += 128) {
		const run = Math.min(128, count - start);
		const bytes = Buffer.alloc(run + 1);
		bytes[0] = run - 1;
		for (let i = 0; i < run; i++) bytes[i + 1] = rgba[(start + i) * 4 + channel];
		parts.push(bytes);
	}
	return Buffer.concat(parts);
}
const colours = ({ rgba }) => Buffer.concat([0, 1, 2].map((channel) => packed(rgba, channel)));
const alpha = ({ rgba }) => Buffer.from(rgba.filter((_, i) => i % 4 === 3));
// 16 and 32 px in the form every macOS reads (colours and a mask); the rest as PNGs, one
// per size and per sharp-screen size.
const icnsParts = [
	['is32', colours(at(16))],
	['s8mk', alpha(at(16))],
	['il32', colours(at(32))],
	['l8mk', alpha(at(32))],
	['ic11', at(32).png], // 16 px on a sharp screen
	['ic12', at(64).png], // 32 px on a sharp screen
	['ic07', at(128).png],
	['ic13', at(256).png], // 128 px on a sharp screen
	['ic08', at(256).png],
	['ic14', at(512).png], // 256 px on a sharp screen
	['ic09', at(512).png],
	['ic10', at(1024).png] // 512 px on a sharp screen
].map(([type, data]) => {
	const head = Buffer.alloc(8);
	head.write(type, 0, 'latin1');
	head.writeUInt32BE(data.length + 8, 4);
	return Buffer.concat([head, data]);
});
const icnsHead = Buffer.alloc(8);
icnsHead.write('icns', 0, 'latin1');
icnsHead.writeUInt32BE(8 + icnsParts.reduce((sum, part) => sum + part.length, 0), 4);
writeFileSync(join(icons, 'icon.icns'), Buffer.concat([icnsHead, ...icnsParts]));

// ── The browser's tab ──────────────────────────────────────────────────────────────────────

writeFileSync(join(root, 'static', 'favicon.svg'), small);

// ── The window's start page ────────────────────────────────────────────────────────────────

writeFileSync(join(root, 'src-tauri', 'fallback', 'icon.svg'), full);

console.log(
	`icons: ${Object.keys(PNGS).length} PNGs, icon.ico (${icoPictures.length} sizes), icon.icns (${icnsParts.length} parts), favicon.svg, fallback/icon.svg`
);
