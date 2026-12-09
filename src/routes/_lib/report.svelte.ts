import { page } from '$app/state';
import { windowFailures } from '#lib/error-id.js';
import { errorText } from '#lib/i18n.js';
import { reportAnswer, reportText, type ReportAnswer } from '#lib/report.js';

/**
 * Where a report stands, exactly one of:
 *
 *   idle     shown, not sent
 *   sending  on its way to this app's server
 *   fix      a field has to be put right first (`field`, with the words that say how)
 *   failed   it was not sent; `elsewhere` says whether the page outside the app is the way now
 *            (not after „too many at once“: waiting is)
 *   sent     it went; `answered` says whether an address to answer went with it
 */
export type ReportStatus =
	| { is: 'idle' }
	| { is: 'sending' }
	| { is: 'fix'; field: 'what' | 'email'; words: string }
	| { is: 'failed'; words: string; elsewhere: boolean }
	| { is: 'sent'; answered: boolean };

/**
 * A report of a problem and its dialog (`report-dialog.svelte`), opened when the person asks for
 * one (⌘K on any screen, Settings › General, the error page). The report is made on each
 * opening: what this window knows and, from the desktop app's own server, its system and the
 * last lines of its log (`GET /api/report`). `text` is shown whole, and nothing leaves before
 * the person presses Send: then `text`, what they wrote and, if they gave one, their address go
 * to this app's server, which sends them on (`POST /api/report`).
 */
export class ProblemReport {
	/** Whether its dialog is open. */
	open = $state(false);
	/** The report, once made; null before. */
	text = $state<string | null>(null);
	making = $state(false);
	/** What the person writes about the problem, and where to answer them (may stay empty). */
	what = $state('');
	email = $state('');
	status = $state<ReportStatus>({ is: 'idle' });

	/**
	 * Opens the dialog and makes the report behind it. Call it from the press that asks for a
	 * report: the dialog then opens within that press, so Back and Escape close it alone and
	 * not the layer it was opened over.
	 */
	ask() {
		this.open = true;
		void this.make();
	}

	/** Closes the dialog. Not while a report is on its way: its answer would have no place. */
	close() {
		if (this.status.is !== 'sending') this.open = false;
	}

	/** Makes the report anew. On the page that says something failed it carries its reference. */
	async make() {
		if (this.making || this.status.is === 'sending') return;
		this.making = true;
		// Three cases: the server's two answers, or none (it did not answer in time, or not as it
		// should).
		let server: ReportAnswer | null = null;
		try {
			const response = await fetch('/api/report', { signal: AbortSignal.timeout(5_000) });
			if (response.ok) server = reportAnswer(await response.json());
		} catch {
			// The server did not answer: the report says so.
		}
		this.text = reportText({
			version: __APP_VERSION__,
			commit: __APP_COMMIT__,
			server,
			window: navigator.userAgent,
			screen: page.route.id,
			reference: page.error?.id,
			failures: windowFailures()
		});
		// A report that went is done: the next one begins empty. One not sent keeps its words.
		if (this.status.is === 'sent') {
			this.what = '';
			this.email = '';
		}
		this.status = { is: 'idle' };
		this.making = false;
	}

	/** Sends the report as it is shown, with what the person wrote. Never rejects. */
	async send() {
		if (this.text === null || this.status.is === 'sending' || this.status.is === 'sent') return;
		if (!this.what.trim()) {
			this.status = { is: 'fix', field: 'what', words: errorText('report_what_empty') };
			return;
		}
		const email = this.email.trim();
		this.status = { is: 'sending' };
		let code: string | undefined;
		try {
			const response = await fetch('/api/report', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ what: this.what, report: this.text, ...(email ? { email } : {}) })
			});
			const body = (await response.json().catch(() => null)) as {
				sent?: unknown;
				code?: unknown;
			} | null;
			if (response.ok && body?.sent === true) {
				this.status = { is: 'sent', answered: email !== '' };
				return;
			}
			code = typeof body?.code === 'string' ? body.code : undefined;
		} catch {
			// This app's own server did not answer: not sent.
		}
		this.status = statusOf(code);
	}
}

/** The window's one report: whatever asks for one opens the same dialog (`problem.ask()`). */
export const problem = new ProblemReport();

/**
 * What a refusal means for the person, by its code (never by its words): a field to put right,
 * a minute to wait, or the page outside the app. Every code nobody named here is the last case,
 * and so is no code at all.
 */
function statusOf(code: string | undefined): ReportStatus {
	switch (code) {
		case 'report_what_empty':
		case 'report_what_too_long':
			return { is: 'fix', field: 'what', words: errorText(code) };
		case 'email_invalid':
			return { is: 'fix', field: 'email', words: errorText(code) };
		case 'report_busy':
			return { is: 'failed', words: errorText(code), elsewhere: false };
		case 'report_too_long':
			return { is: 'failed', words: errorText(code), elsewhere: true };
		default:
			// Not sent, not signed in, or a code this copy does not know: the same words and way.
			return { is: 'failed', words: errorText('report_not_sent'), elsewhere: true };
	}
}
