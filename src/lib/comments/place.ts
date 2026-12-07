/*
 * A point a comment is on: a place on a board's page, or on a slide. It is kept in the note's
 * `detail` as `at:x,y`, the two numbers in the kind's own space (a board: its page's units; a
 * slide: parts of its width and height, from 0 to 1). The thing the point is on is the note's
 * record (the board's page, the slide). No other detail begins with `at:`; a sheet's is a
 * range, `B2:C5`.
 */

export type Point = { x: number; y: number };

const FORM = /^at:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/;

/** A point as a note's detail, with this many digits after the point. */
export function pointDetail(point: Point, digits = 0): string {
	const n = (value: number) => String(Number(value.toFixed(digits)));
	return `at:${n(point.x)},${n(point.y)}`;
}

/** The point a note's detail names; null where it names none (no detail, a range). */
export function pointOf(detail: string | undefined): Point | null {
	const found = FORM.exec(detail ?? '');
	return found ? { x: Number(found[1]), y: Number(found[2]) } : null;
}
