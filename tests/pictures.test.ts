import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dataUrl, readDataUrl, readPicture } from '../src/lib/pictures/bytes.ts';
import { keepPictures } from '../src/lib/pictures/files.ts';
import { putPictures, takePictures } from '../src/lib/pictures/markdown.ts';
import { pictureRef, readRef, refsIn, replaceRefs } from '../src/lib/pictures/ref.ts';
import { LIMITS } from '../src/lib/errors.ts';
import { ArtifactError } from '../src/lib/live/error.ts';
import { sample } from './picture-samples.ts';

const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');
const utf8 = (s: string) => new TextEncoder().encode(s);
const code = (work: () => unknown) => {
	try {
		work();
		return 'no refusal';
	} catch (e) {
		assert.ok(e instanceof ArtifactError, String(e));
		return e.code;
	}
};

test('a reference is found in any text, with its name and its size', () => {
	const a = pictureRef('k57abc', 1200, 800);
	assert.equal(a, 'picture:k57abc-1200x800');
	assert.deepEqual(readRef(a), { ref: a, name: 'k57abc', w: 1200, h: 800 });
	for (const not of ['', 'picture:', 'picture:x', 'picture:x-0x5', 'picture:X-1x1', ` ${a}`, 7]) {
		assert.equal(readRef(not), null, String(not));
	}
	const json = JSON.stringify({ md: `![Pies](${a}) and ![](picture:two-9x7)`, again: a });
	assert.deepEqual(
		refsIn(json).map((ref) => ref.name),
		['k57abc', 'two']
	);
	assert.deepEqual(refsIn('https://example.com/picture:'), []);
	const renamed = replaceRefs(json, new Map([['two', 'picture:1-9x7']]));
	assert.ok(renamed.includes('![](picture:1-9x7)') && renamed.includes(a));
});

test('a picture is told by its bytes, with its size', () => {
	const is = (bytes: Uint8Array) => {
		const { type, w, h } = readPicture(bytes);
		return `${type} ${w}x${h}`;
	};
	assert.equal(is(sample('png')), 'image/png 12x8');
	assert.equal(is(sample('gif')), 'image/gif 12x8');
	assert.equal(is(sample('webp')), 'image/webp 12x8');
	assert.equal(is(sample('webpLossless')), 'image/webp 12x8');
	assert.equal(is(sample('webpAlpha')), 'image/webp 9x7');
	// Turned by a quarter: as it is shown.
	assert.equal(is(sample('photo')), 'image/jpeg 8x12');
	const svg = (attributes: string) => is(utf8(`<svg ${attributes}></svg>`));
	assert.equal(svg('width="40" height="30px"'), 'image/svg+xml 40x30');
	assert.equal(svg('viewBox="0 0 200 100"'), 'image/svg+xml 200x100');
	assert.equal(svg('width="50" viewBox="0 0 200 100"'), 'image/svg+xml 50x25');
	assert.equal(svg('width="100%"'), 'image/svg+xml 300x150');
	assert.equal(
		is(utf8('﻿<?xml version="1.0"?>\n<!-- a > b --><!DOCTYPE svg><svg viewBox="0,0,8,9"/>')),
		'image/svg+xml 8x9'
	);
});

test('a photo is kept without what the camera wrote, and still stands upright', () => {
	const before = sample('photo');
	assert.ok(text(before).includes('CamMaker') && text(before).includes('taken at home'));
	const { bytes, w, h } = readPicture(before);
	assert.ok(!text(bytes).includes('CamMaker') && !text(bytes).includes('taken at home'));
	// Read again it is the same: how it is turned stayed, the picture itself is untouched.
	assert.deepEqual(readPicture(bytes), { type: 'image/jpeg', w, h, bytes });
	const scan = (b: Uint8Array) => text(b).slice(text(b).indexOf('\xff\xda'));
	assert.equal(scan(bytes), scan(before));
});

test('anything else is refused, also when it says it is a picture', () => {
	for (const not of [
		utf8(''),
		utf8('GIF'),
		utf8('<html><svg></svg></html>'),
		utf8('<script></script><svg></svg>'),
		utf8('%PDF-1.7'),
		sample('png').slice(0, 20),
		sample('photo').slice(0, 40),
		utf8('<svg width="99999" height="1"></svg>'),
		new Uint8Array([0xff, 0xd8, 0xff]),
		new Uint8Array(40)
	]) {
		assert.equal(
			code(() => readPicture(not)),
			'picture_invalid',
			text(not).slice(0, 20)
		);
	}
	assert.equal(
		code(() => readPicture(new Uint8Array(LIMITS.pictureBytes + 1))),
		'picture_too_large'
	);
});

test('a picture goes into an address and comes back', () => {
	const { type, bytes } = readPicture(sample('webp'));
	const url = dataUrl(type, bytes);
	assert.deepEqual(readDataUrl(url), readPicture(sample('webp')));
	// The bytes say what it is, not the address.
	assert.equal(readDataUrl(url.replace('webp', 'png')).type, 'image/webp');
	const large = new Uint8Array(100_000).fill(7);
	assert.deepEqual(
		Uint8Array.from(Buffer.from(dataUrl('image/png', large).split(',')[1], 'base64')),
		large
	);
	for (const not of [
		'https://example.com/a.png',
		'data:text/html;base64,PGI+',
		'data:image/png,%89PNG',
		'data:image/png;base64,%%%',
		dataUrl('image/png', utf8('<html>'))
	]) {
		assert.equal(
			code(() => readDataUrl(not)),
			'picture_invalid',
			not.slice(0, 30)
		);
	}
});

const urlOf = (name: Parameters<typeof sample>[0]) => {
	const { type, bytes } = readPicture(sample(name));
	return dataUrl(type, bytes);
};

test('a Markdown file holds its pictures at its end, and gives them back beside the text', () => {
	const md =
		'# Menu\n\n![Pies](picture:k1-12x8)\n\nAgain ![](picture:k1-12x8) and ![b](picture:k2-9x7)\n\n![gone](picture:k3-5x5)\n';
	const file = putPictures(
		md,
		new Map([
			['k1', urlOf('webp')],
			['k2', urlOf('webpAlpha')]
		])
	);
	const [above, below] = file.split('\n\n[picture-1]: ');
	assert.ok(above.includes('![Pies][picture-1]') && above.includes('![b][picture-2]'));
	assert.ok(above.includes('![gone](picture:k3-5x5)'));
	assert.equal(below.trim().split('\n').length, 2);
	const { text, pictures } = takePictures(file);
	assert.equal(text, md.replaceAll('k1', '1').replaceAll('k2', '2'));
	assert.deepEqual(pictures, { 1: urlOf('webp'), 2: urlOf('webpAlpha') });
	assert.deepEqual(takePictures(md), { text: md, pictures: {} });
});

test('it also takes the forms other programs write, and no file that is no picture', () => {
	const png = urlOf('png');
	const { text, pictures } = takePictures(
		`![a](${png})\n\n![b](<${png}> "A title")\n\n![c][Logo]\n\n[logo]: <${png}>\n[other]: https://example.com\n`
	);
	assert.equal(
		text,
		'![a](picture:1-12x8)\n\n![b](picture:1-12x8 "A title")\n\n![c](picture:1-12x8)\n\n[other]: https://example.com\n'
	);
	assert.deepEqual(Object.keys(pictures), ['1']);
	assert.equal(
		code(() => takePictures('![x](data:image/png;base64,aGVsbG8=)')),
		'picture_invalid'
	);
});

test('records from a file get their pictures kept, each once, and name them', async () => {
	const kept: number[] = [];
	const add = async (bytes: Uint8Array) => `picture:id${kept.push(bytes.length)}-12x8`;
	const records = [
		{ id: 'a', json: '{"p":"picture:1-12x8"}' },
		{ id: 'b', json: '{"p":"picture:1-12x8","q":"picture:7-1x1"}' }
	];
	const out = await keepPictures(records, { 1: urlOf('png'), 2: urlOf('gif') }, add);
	assert.deepEqual(
		out.map(({ json }) => json),
		['{"p":"picture:id1-12x8"}', '{"p":"picture:id1-12x8","q":"picture:7-1x1"}']
	);
	assert.equal(kept.length, 1);
	assert.equal(await keepPictures(records, undefined, add), records);
});
