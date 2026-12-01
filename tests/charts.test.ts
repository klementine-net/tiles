import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	along,
	axisFormat,
	fitLabel,
	labelRoom,
	formatChange,
	formatFigure,
	formatValue,
	linePath,
	loneValues,
	niceScale,
	pickLabels
} from '../src/lib/charts/scale.ts';

/*
 * The arithmetic under the charts: round scales, one tick style per axis, which labels get
 * room, and a line that breaks where a value is missing.
 */

test('a scale covers its values in round steps', () => {
	assert.deepEqual(niceScale([1200, 1500, 1750]).ticks, [1200, 1400, 1600, 1800]);
	assert.deepEqual(niceScale([3, 7, 12], { zero: true }).ticks, [0, 5, 10, 15]);
	assert.deepEqual(niceScale([0.12, 0.31]).ticks, [0.1, 0.15, 0.2, 0.25, 0.3, 0.35]);
	// Below zero as well: bars grow down from the baseline.
	assert.deepEqual(niceScale([-4, 9], { zero: true }).ticks, [-5, 0, 5, 10]);
});

test('a scale with nothing, one value or equal values still has room', () => {
	assert.deepEqual(niceScale([]).ticks, [0, 0.25, 0.5, 0.75, 1]);
	assert.deepEqual(niceScale([null, null], { zero: true }).ticks, [0, 0.25, 0.5, 0.75, 1]);
	const one = niceScale([40]);
	assert.ok(one.min < 40 && one.max > 40 && one.min >= 0);
	const zero = niceScale([0, 0], { zero: true });
	assert.deepEqual([zero.min, zero.max], [0, 1]);
	const below = niceScale([-3]);
	assert.ok(below.min < -3 && below.max > -3);
});

test('numbers too close to tell apart still give a scale, and it ends', () => {
	// Two timestamps a millisecond apart, long ids, a hundred billion and a bit: adding a round
	// step to these rounds back to the same number, which once made the scale never end.
	for (const values of [
		[1732500000001, 1732500000003],
		[20261125000001, 20261125000002],
		[100000000000.1, 100000000000.3],
		[1000000000000, 1000000000004],
		[10000000000001, 10000000000002, 10000000000003],
		[Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER],
		[1e-320, 2e-320],
		[-1e300, 1e300]
	]) {
		const scale = niceScale(values);
		assert.ok(scale.ticks.length >= 2 && scale.ticks.length <= 13, String(values));
		assert.ok(scale.min <= Math.min(...values) && scale.max >= Math.max(...values), String(values));
		assert.ok(scale.ticks.every(Number.isFinite), String(values));
	}
});

test('a value sits between the ends', () => {
	const scale = niceScale([0, 100], { zero: true });
	assert.equal(along(scale, 0), 0);
	assert.equal(along(scale, 50), 0.5);
	assert.equal(along(scale, 100), 1);
});

test('an axis writes its ticks one way: in full under 10,000, compact from there', () => {
	const small = niceScale([1200, 1750]);
	assert.deepEqual(small.ticks.map(axisFormat(small, 'en')), ['1,200', '1,400', '1,600', '1,800']);
	const big = niceScale([0, 42_000], { zero: true });
	assert.deepEqual(big.ticks.map(axisFormat(big, 'en')), ['0', '20K', '40K', '60K']);
	const fine = niceScale([0.12, 0.31]);
	assert.equal(axisFormat(fine, 'en')(0.15), '0.15');
	assert.equal(axisFormat(fine, 'de')(0.15), '0,15');
});

test('compact ticks keep the digits their step needs, so no two read alike', () => {
	for (const values of [
		[1_210_000, 1_340_000],
		[12_345, 12_390],
		[1_000_010, 1_000_050],
		[0, 42_000]
	]) {
		const scale = niceScale(values);
		const written = scale.ticks.map(axisFormat(scale, 'en'));
		assert.equal(new Set(written).size, written.length, written.join(' '));
	}
	const millions = niceScale([1_210_000, 1_340_000]);
	assert.deepEqual(millions.ticks.map(axisFormat(millions, 'en')), [
		'1.2M',
		'1.25M',
		'1.3M',
		'1.35M'
	]);
});

test('values, figures and changes read as a person writes them', () => {
	assert.equal(formatValue(1234.567, 'en'), '1,234.57');
	assert.equal(formatValue(1234.567, 'de'), '1.234,57');
	assert.equal(formatFigure(1284, 'en'), '1,284');
	assert.equal(formatFigure(12_940, 'en'), '12.9K');
	assert.equal(formatFigure(4_200_000, 'en'), '4.2M');
	assert.equal(formatChange(0.12, 'en'), '+12%');
	assert.equal(formatChange(-0.045, 'en'), '-4.5%');
	assert.equal(formatChange(0, 'en'), '0%');
});

test('a small value keeps the digits that say something', () => {
	assert.equal(formatValue(-0.004, 'en'), '-0.004');
	assert.equal(formatValue(0.12345, 'en'), '0.123');
	assert.equal(formatValue(0, 'en'), '0');
	assert.equal(formatFigure(-0.004, 'en'), '-0.004');
});

test('a label is cut to the room it has', () => {
	assert.equal(fitLabel('Jan', 72), 'Jan');
	assert.equal(fitLabel('Team Donaudampfschifffahrt', 72), 'Team Dona…');
	assert.equal(fitLabel('Team Donaudampfschifffahrt', 300), 'Team Donaudampfschifffahrt');
	// At a slide's size the same room holds fewer letters.
	assert.equal(fitLabel('Team Donaudampfschifffahrt', 132, 22), 'Team Don…');
	assert.equal(fitLabel('Abc', 4), 'A…');
});

test('short labels stand closer, long ones get the most there is', () => {
	assert.equal(labelRoom(['Q1', 'Q2', 'Q3', 'Q4'], 72), 32.5);
	assert.equal(labelRoom(['2025-01', '2025-02'], 72), 65);
	assert.equal(labelRoom(['Team Donaudampfschifffahrt'], 72), 72);
	assert.equal(labelRoom([], 72), 26);
});

test('when labels do not all fit, the first and the last stay', () => {
	assert.deepEqual(pickLabels(4, 10), [0, 1, 2, 3]);
	assert.deepEqual(pickLabels(12, 4), [0, 4, 7, 11]);
	assert.deepEqual(pickLabels(12, 2), [0, 11]);
	assert.deepEqual(pickLabels(12, 1), [0]);
	assert.deepEqual(pickLabels(0, 4), []);
});

test('a value with no neighbour is named, so the chart can draw its dot', () => {
	assert.deepEqual(loneValues([1, null, 3, null, 5]), [0, 2, 4]);
	assert.deepEqual(loneValues([1, 2, null, 4]), [3]);
	assert.deepEqual(loneValues([1, 2, 3]), []);
	assert.deepEqual(loneValues([5]), [0]);
	assert.deepEqual(loneValues([null, null]), []);
});

test('a line breaks where a value is missing', () => {
	assert.equal(
		linePath([{ x: 0, y: 10 }, { x: 10, y: 5 }, null, { x: 30, y: 2 }, { x: 40, y: 0 }]),
		'M0 10L10 5M30 2L40 0'
	);
	assert.equal(linePath([null, null]), '');
});
