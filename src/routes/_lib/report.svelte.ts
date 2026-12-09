import { page } from '$app/state';
import { windowFailures } from '#lib/error-id.js';
import { reportAnswer, reportText, type ReportAnswer } from '#lib/report.js';

/**
 * A report of a problem, made when the person asks for one (Settings › General, the error
 * page): what this window knows and, from the desktop app's own server, its system and the last
 * lines of its log (`/api/report`). Nothing is sent anywhere: `text` is shown whole and the
 * person copies it into the form on GitHub (`report-block.svelte`).
 */
export class ProblemReport {
	/** The report, once made; null before. */
	text = $state<string | null>(null);
	making = $state(false);

	/** Makes the report anew. `reference` is the error page's, when it is made there. */
	async make(reference?: string) {
		if (this.making) return;
		this.making = true;
		// Three cases: the server's two answers, or none (it did not answer, or not as it should).
		let server: ReportAnswer | null = null;
		try {
			const response = await fetch('/api/report');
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
			reference,
			failures: windowFailures()
		});
		this.making = false;
	}
}
