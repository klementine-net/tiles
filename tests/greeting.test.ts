import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_PARTS, GREETINGS_PER_PART, dayPart, greetingFor } from '../src/lib/greeting.ts';
import en from '../messages/en.json' with { type: 'json' };
import de from '../messages/de.json' with { type: 'json' };

/*
 * Home's greeting: which part of the day an hour is, which line a day gets, and that every
 * line has its words in both languages.
 */

const at = (iso: string) => new Date(iso);

test('every hour belongs to exactly one part of the day', () => {
	const parts = Array.from({ length: 24 }, (_, hour) => dayPart(hour));
	assert.deepEqual(parts.slice(5, 12), Array(7).fill('morning'));
	assert.deepEqual(parts.slice(12, 18), Array(6).fill('afternoon'));
	assert.deepEqual(parts.slice(18, 23), Array(5).fill('evening'));
	assert.deepEqual([...parts.slice(23), ...parts.slice(0, 5)], Array(6).fill('night'));
	for (const part of parts) assert.ok(DAY_PARTS.includes(part));
});

test('the line is the same all day within a part of the day, and another the next day', () => {
	const first = greetingFor(at('2026-11-26T18:05:00'));
	assert.equal(first.part, 'evening');
	assert.deepEqual(greetingFor(at('2026-11-26T22:59:00')), first);
	const next = greetingFor(at('2026-11-27T19:00:00'));
	assert.equal(next.part, 'evening');
	assert.notEqual(next.line, first.line);
	// Over three days every line of a part has had its turn.
	const lines = [26, 27, 28].map((day) => greetingFor(at(`2026-11-${day}T09:00:00`)).line);
	assert.deepEqual([...lines].sort(), [0, 1, 2]);
});

test('the night does not change its line at midnight', () => {
	const before = greetingFor(at('2026-11-26T23:30:00'));
	const after = greetingFor(at('2026-11-27T02:00:00'));
	assert.equal(before.part, 'night');
	assert.deepEqual(after, before);
	// New Year's night too.
	assert.deepEqual(greetingFor(at('2027-01-01T01:00:00')), greetingFor(at('2026-12-31T23:10:00')));
});

test('a line is always one of the part’s lines', () => {
	for (let day = 1; day <= 366; day += 5) {
		for (const hour of [0, 6, 13, 19, 23]) {
			const { line } = greetingFor(new Date(2028, 0, day, hour));
			assert.ok(Number.isInteger(line) && line >= 0 && line < GREETINGS_PER_PART);
		}
	}
});

test('every line has its words in English and in German, none shouts, and none is long', () => {
	for (const part of DAY_PARTS) {
		for (let n = 1; n <= GREETINGS_PER_PART; n++) {
			const key = `greeting_${part}_${n}`;
			for (const [name, words] of [
				['en', en],
				['de', de]
			] as const) {
				const line = (words as Record<string, string>)[key];
				assert.ok(line, `${name} ${key}`);
				assert.ok(!line.includes('!'), `${name} ${key} has an exclamation mark`);
				// One line, or two beats where the words carry a break; never more.
				const beats = line.split('\n');
				assert.ok(beats.length <= 2, `${name} ${key} has more than two beats`);
				for (const beat of beats) {
					assert.ok(beat && beat.trim() === beat, `${name} ${key} has a loose or empty beat`);
				}
				// A small phone fits about 22 letters of a beat in a line, and a line alone may
				// wrap once (roughly; e2e/shape.e2e.ts measures the real room at every width).
				const most = beats.length === 2 ? 22 : 40;
				for (const beat of beats) {
					assert.ok(beat.length <= most, `${name} ${key} is long: “${beat}”`);
				}
			}
		}
	}
});
