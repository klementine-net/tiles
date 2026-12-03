/*
 * The arithmetic under a chart: a scale with round steps, how its ticks are written, which of
 * many labels get room, and a line's path with its gaps. No DOM in here, so it is tested on
 * its own (tests/charts.test.ts) and the charts stay drawing only.
 */

/** One line or one set of bars: its name and a value per label, null where there is none. */
export type Series = { name: string; values: (number | null)[] };

export type Scale = { min: number; max: number; ticks: number[] };

/** The round step at or above `raw`: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(raw: number): number {
	const power = 10 ** Math.floor(Math.log10(raw));
	const part = raw / power;
	const nice = part <= 1 ? 1 : part <= 2 ? 2 : part <= 2.5 ? 2.5 : part <= 5 ? 5 : 10;
	return nice * power;
}

/** Cuts the dust floating-point steps leave behind (0.30000000000000004). */
const clean = (value: number) => Number(value.toPrecision(12));

/**
 * A scale that covers `values` in about `count` round steps. `zero` puts zero on it: bars grow
 * from a baseline, so theirs always has it; a line's scale may start where its values do.
 * With nothing to cover it runs from 0 to 1.
 */
export function niceScale(
	values: readonly (number | null)[],
	{ zero = false, count = 4 }: { zero?: boolean; count?: number } = {}
): Scale {
	const numbers = values.filter((v): v is number => v !== null && Number.isFinite(v));
	let low = numbers.length ? Math.min(...numbers) : 0;
	let high = numbers.length ? Math.max(...numbers) : 1;
	if (zero) {
		low = Math.min(0, low);
		high = Math.max(0, high);
	}
	if (low === high) {
		// One value (or all the same): room around it, never below zero for a positive one.
		const room = low === 0 ? 1 : Math.abs(low) * 0.5;
		high = low + room;
		low = low >= 0 ? Math.max(0, low - room) : low - room;
	}
	// Numbers that differ only past the digits a double keeps apart (two timestamps a millisecond
	// apart at 1.7e12) leave no step worth the name: the scale then spans what it can tell apart.
	const least = Math.max(Math.abs(low), Math.abs(high)) * 1e-9;
	const step = niceStep(Math.max((high - low) / count, least, Number.MIN_VALUE * 1e9));
	const min = clean(Math.floor(low / step) * step);
	const steps = Math.min(
		MAX_TICKS,
		Math.max(1, Math.round((Math.ceil(high / step) * step - min) / step))
	);
	// Counted, never added up: adding a step to a large value can round back to the value.
	const ticks = Array.from({ length: steps + 1 }, (_, i) => clean(min + i * step));
	// Past what a double tells apart the last tick can fall short of the highest value: the
	// scale still covers it.
	return { min: Math.min(min, low), max: Math.max(ticks[ticks.length - 1], high), ticks };
}

/** No scale has more ticks than this, whatever it is handed. */
const MAX_TICKS = 12;

/** Where `value` sits between the scale's ends, 0 to 1. */
export const along = (scale: Scale, value: number) =>
	scale.max === scale.min ? 0 : (value - scale.min) / (scale.max - scale.min);

/**
 * How an axis writes its ticks, one style for all of them: in full below 10,000 (with the
 * decimals its step needs), compact from there (10K, 1.5M), and never two ticks alike.
 */
export function axisFormat(scale: Scale, locale: string): (value: number) => string {
	const reach = Math.max(Math.abs(scale.min), Math.abs(scale.max));
	const step = scale.ticks.length > 1 ? Math.abs(scale.ticks[1] - scale.ticks[0]) : 1;
	if (reach >= 10_000) {
		// Compact (10K, 1.25M), with as many decimals as the step needs in that unit: ticks 50,000
		// apart at 1.2M are 1.2M, 1.25M, 1.3M, never „1.3M“ twice.
		const unit = reach >= 1e12 ? 1e12 : reach >= 1e9 ? 1e9 : reach >= 1e6 ? 1e6 : 1e3;
		const digits = Math.max(0, Math.ceil(-Math.log10(step / unit) - 1e-9));
		// Steps finer than three decimals of the unit (1,000,010 and 1,000,020) are written in full.
		if (digits <= 3) {
			const compact = new Intl.NumberFormat(locale, {
				notation: 'compact',
				minimumFractionDigits: 0,
				maximumFractionDigits: digits
			});
			return (value) => compact.format(value);
		}
	}
	const decimals = step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step)));
	const full = new Intl.NumberFormat(locale, {
		minimumFractionDigits: decimals,
		maximumFractionDigits: decimals
	});
	return (value) => full.format(value);
}

/**
 * A value as a tooltip, a table or a legend writes it: in full, at most two decimals; below one,
 * three digits that say something (0.004 is not „0“).
 */
export function formatValue(value: number, locale: string): string {
	const small = value !== 0 && Math.abs(value) < 1;
	return new Intl.NumberFormat(
		locale,
		small ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 2 }
	).format(value);
}

/** A value as a big number: in full below 10,000, compact from there (12.9K, 4.2M). */
export function formatFigure(value: number, locale: string): string {
	return Math.abs(value) >= 10_000
		? new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
		: formatValue(value, locale);
}

/** A share as a signed percentage: +12%, −4.5%. */
export function formatChange(share: number, locale: string): string {
	return new Intl.NumberFormat(locale, {
		style: 'percent',
		maximumFractionDigits: Math.abs(share) < 0.1 ? 1 : 0,
		signDisplay: 'exceptZero'
	}).format(share);
}

/**
 * Which of `count` labels are written, standing `gap` px apart, when each needs `room` px: the
 * most that are clear of each other, as evenly spread as whole steps allow, always the first
 * and the last. `ends` is what the first two and the last two need between them, more than
 * `room` where the outer ones are written inwards from the chart's ends. Only the first where
 * two do not fit.
 */
export function pickLabels(count: number, gap: number, room: number, ends = room): number[] {
	if (count <= 0) return [];
	const whole = (count - 1) * gap;
	for (let n = Math.min(count, Math.floor(whole / room) + 1); n > 2; n--) {
		const picked = Array.from({ length: n }, (_, i) => Math.round((i * (count - 1)) / (n - 1)));
		const clear = picked.every(
			(at, i) =>
				i === 0 || (at - picked[i - 1]) * gap >= (i === 1 || i === n - 1 ? ends : room) - 1e-6
		);
		if (clear) return picked;
	}
	return count > 1 && whole >= (count === 2 ? room : 2 * room) ? [0, count - 1] : [0];
}

/**
 * The room each of the picked labels has, in px of the `whole` width they share, so that none
 * reaches into the next. `inwards`: the first and the last are written inwards from the two
 * ends and not around their place, so there one and a half labels share a gap (two, where
 * they are the only ones).
 */
export function labelSpan(
	picked: readonly number[],
	gap: number,
	whole: number,
	inwards = false
): number {
	const n = picked.length;
	return picked.reduce((least, at, i) => {
		if (i === 0) return least;
		const share = !inwards ? 1 : n === 2 ? 2 : i === 1 || i === n - 1 ? 1.5 : 1;
		return Math.min(least, ((at - picked[i - 1]) * gap) / share);
	}, whole);
}

/**
 * The room one label along the bottom is given, in px: what the longest label needs, and no more
 * than `most` (longer ones are cut to it, see fitLabel). Short labels („Q1“) stand closer, so
 * more of them are written.
 */
export function labelRoom(labels: readonly string[], most: number, size?: number): number {
	const letter = size ? size * 0.56 : 6.5;
	const longest = labels.reduce((max, label) => Math.max(max, label.length), 0);
	return Math.min(most, Math.max(letter * 4, longest * letter + letter * 3));
}

/**
 * What the first two labels and the last two need between them where the outer ones are written
 * inwards from the ends (a line's), in px: one and a half of the longest label and a space.
 */
export function endRoom(labels: readonly string[], room: number, size?: number): number {
	const letter = size ? size * 0.56 : 6.5;
	const longest = labels.reduce((max, label) => Math.max(max, label.length), 0);
	return Math.max(room, 1.5 * Math.min(longest * letter, room - letter) + 2 * letter);
}

/**
 * A label cut to the room it has, in px: whole when it fits, else its start and „…“. `size` is
 * the size of its letters in px (the caption's when left out); a letter is taken as a little
 * over half of that wide, which holds for the app's face.
 */
export function fitLabel(label: string, room: number, size?: number): string {
	const letter = size ? size * 0.56 : 6.5;
	const fits = Math.max(2, Math.floor((room - letter) / letter));
	return label.length <= fits ? label : label.slice(0, fits - 1).trimEnd() + '…';
}

/**
 * The values that stand alone: one with no value on either side has no line to it, so the chart
 * draws it as a dot (a weekly figure in a daily table would otherwise not show at all).
 */
export function loneValues(values: readonly (number | null)[]): number[] {
	return values.flatMap((value, i) =>
		value !== null && (values[i - 1] ?? null) === null && (values[i + 1] ?? null) === null
			? [i]
			: []
	);
}

/**
 * A line through the points as an SVG path. A null breaks the line (no value is not zero), and
 * a point with no neighbour is left to its dot (loneValues).
 */
export function linePath(points: readonly ({ x: number; y: number } | null)[]): string {
	let path = '';
	let open = false;
	for (const point of points) {
		if (!point) {
			open = false;
			continue;
		}
		path += `${open ? 'L' : 'M'}${round(point.x)} ${round(point.y)}`;
		open = true;
	}
	return path;
}

const round = (value: number) => Math.round(value * 100) / 100;
