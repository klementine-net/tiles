import { ConvexError } from 'convex/values';
import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';

/*
 * The words live in messages/{locale}.json, compiled by Paraglide into `m.*` (src/lib/paraglide,
 * generated; strategy in vite.config.ts). This file holds what Paraglide doesn't: error codes →
 * words, and relative times.
 */

type MessageFn = () => string;
const messages = m as unknown as Record<string, MessageFn | undefined>;
const warnedCodes = new Set<string>();

/** The error code a Convex call threw (`{ code, detail }`); undefined for anything else. */
export function codeOf(error: unknown): string | undefined {
	if (!(error instanceof ConvexError)) return undefined;
	const code = (error.data as { code?: unknown } | undefined)?.code;
	return typeof code === 'string' ? code : undefined;
}

/** The words for an error code; unknown codes get the generic line (warned once per code). */
export function errorText(code: string | undefined): string {
	const message = code ? messages[`err_${code}`] : undefined;
	if (message) return message();
	if (code && !warnedCodes.has(code)) {
		warnedCodes.add(code);
		console.warn(`[i18n] no message for error code "${code}"`);
	}
	return m.err_unknown();
}

/** "5 minutes ago", "yesterday" in the viewer's language. */
export function ago(ms: number, now = Date.now()): string {
	const seconds = Math.round((ms - now) / 1000);
	const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' });
	const steps: [Intl.RelativeTimeFormatUnit, number][] = [
		['year', 31_536_000],
		['month', 2_592_000],
		['week', 604_800],
		['day', 86_400],
		['hour', 3_600],
		['minute', 60]
	];
	for (const [unit, size] of steps) {
		if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
	}
	return rtf.format(0, 'minute');
}

/**
 * A moment as its day and its time, as a list of moments reads best: „Today, 14:05“,
 * „Yesterday, 09:12“, „16 Nov, 18:40“; the year only when it is not this one.
 */
export function dayTime(ms: number, now = Date.now()): string {
	const locale = getLocale();
	const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(ms);
	const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);
	const days = Math.round((midnight(now) - midnight(ms)) / 86_400_000);
	if (days === 0) return m.day_today({ time });
	if (days === 1) return m.day_yesterday({ time });
	const thisYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
	return new Intl.DateTimeFormat(locale, {
		day: 'numeric',
		month: 'short',
		...(thisYear ? {} : { year: 'numeric' }),
		hour: 'numeric',
		minute: '2-digit'
	}).format(ms);
}

/** A moment as a date and a time in the reader's language („18 Nov 2026, 14:05“). */
export function dateTime(ms: number): string {
	return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(
		ms
	);
}
