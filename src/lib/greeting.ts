/*
 * Home's greeting: a line that follows the time of day, as the person's own clock has it (the
 * app asks for no place and keeps none). Each part of the day has three lines, each with a
 * little character of its own (plain ones sound boring; they are this app's own, not
 * another product's); which one is shown is fixed for a day, so the line is the same every
 * time Home is opened that day and another one tomorrow. The words are in the messages
 * (`greeting_<part>_<n>`); this only picks. A line may carry one line break: it is then said
 * in two beats, a set-up and its turn.
 */

export const DAY_PARTS = ['morning', 'afternoon', 'evening', 'night'] as const;
export type DayPart = (typeof DAY_PARTS)[number];

/** How many lines each part of the day has. */
export const GREETINGS_PER_PART = 3;

/** The part of the day an hour (0 to 23) belongs to: every hour to exactly one. */
export function dayPart(hour: number): DayPart {
	if (hour >= 5 && hour < 12) return 'morning';
	if (hour >= 12 && hour < 18) return 'afternoon';
	if (hour >= 18 && hour < 23) return 'evening';
	return 'night';
}

/** The day of the year of a date on the person's clock, from 1. */
function dayOfYear(date: Date): number {
	// Noon against noon, so a clock change in between never moves a day.
	const start = new Date(date.getFullYear(), 0, 0, 12);
	const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
	return Math.round((noon.getTime() - start.getTime()) / 86_400_000);
}

/**
 * Which greeting a moment gets: the part of the day, and which of its lines. The night
 * after midnight belongs to the evening before it, so the line does not
 * change at twelve.
 */
export function greetingFor(date: Date): { part: DayPart; line: number } {
	const part = dayPart(date.getHours());
	const day = new Date(date);
	if (part === 'night' && date.getHours() < 5) day.setDate(day.getDate() - 1);
	return { part, line: (dayOfYear(day) + DAY_PARTS.indexOf(part)) % GREETINGS_PER_PART };
}
