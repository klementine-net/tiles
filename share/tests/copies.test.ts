import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KIND_IDS, type Kind } from '../../src/lib/kinds/records.ts';
import { KIND_SHARED } from '../../src/lib/kinds/shared.ts';
import { readSharedCards } from '../../src/lib/kinds/dashboard/shared.ts';
import { ArtifactError } from '../../src/lib/live/error.ts';
import { SAMPLES, sampleCopy } from './samples.ts';

/* What a copy of each kind holds: all that the tile shows, and nothing that stays behind. */

test('every kind can be shared, and has a sample here', () => {
	assert.deepEqual(Object.keys(KIND_SHARED).sort(), [...KIND_IDS].sort());
	assert.deepEqual(Object.keys(SAMPLES).sort(), [...KIND_IDS].sort());
});

for (const kind of Object.keys(SAMPLES) as Kind[]) {
	test(`a ${kind} written and read back is the same, without what is private`, () => {
		const { file } = sampleCopy(kind);
		assert.ok(!file.includes('PRIVATE'), file);
		const read = KIND_SHARED[kind]!.read(file);
		assert.equal(read.title, SAMPLES[kind]!.title);
		assert.ok(read.records.length >= SAMPLES[kind]!.records.length);
		// A dashboard's copy is only looked at: its cards are no dashboard's records.
		if (kind === 'dashboard') return;
		const again = KIND_SHARED[kind]!.write({
			title: read.title!,
			records: read.records,
			tables: new Map(),
			pictures: new Map(Object.entries(read.pictures ?? {}))
		});
		assert.equal(again, file);
		// Its pictures are in the file, and only beside what it says once it is read.
		const named = SAMPLES[kind]!.pictures?.size ?? 0;
		assert.equal(Object.keys(read.pictures ?? {}).length, named);
		assert.ok(!JSON.stringify(read.records).includes('data:image/'));
		assert.equal(file.includes('data:image/svg+xml;base64,'), named > 0);
	});
}

test('a record that cannot be read is left out, not sent', () => {
	for (const kind of Object.keys(KIND_SHARED) as Kind[]) {
		const file = KIND_SHARED[kind]!.write({
			title: 'x',
			records: [
				{ id: 'x', json: '{"broken' },
				{ id: 'y', json: '{"id":"y","type":"PRIVATE"}' }
			],
			tables: new Map(),
			pictures: new Map()
		});
		assert.ok(!/broken|PRIVATE/.test(file), `${kind}: ${file}`);
	}
});

test('a dashboard’s copy is checked card by card', () => {
	const read = (cards: unknown) =>
		readSharedCards(JSON.stringify({ format: 'tiles-dashboard-copy', version: 1, cards }));
	assert.deepEqual(read([{ kind: 'stat', width: 1, rows: [[1]], cut: 'many', from: 'x' }]).cards, [
		{ kind: 'stat', title: '', width: 1, rows: [[1]] }
	]);
	for (const cards of [
		'cards',
		[{ kind: 'image' }],
		[{ kind: 'stat', width: 9 }],
		[{ kind: 'stat', title: 'x'.repeat(121) }],
		[{ kind: 'table', rows: 'rows' }],
		[{ kind: 'table', rows: [[{}]] }],
		[{ kind: 'text', text: 7 }],
		[null],
		Array.from({ length: 101 }, () => ({ kind: 'text' }))
	]) {
		assert.throws(() => read(cards), ArtifactError, JSON.stringify(cards).slice(0, 80));
	}
	for (const text of ['', '{}', 'null', '[]', '{"format":"tiles-dashboard-copy","version":2}']) {
		assert.throws(() => readSharedCards(text), ArtifactError, text);
	}
});
