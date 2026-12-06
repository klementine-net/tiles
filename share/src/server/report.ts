import { REASONS, REPORT_LIMITS, type Reason } from '../reasons.ts';
import { ShareError } from './errors.ts';
import type { Env, SharedTile } from './store.ts';

/*
 * Someone says that a tile should not be here. It is written down, and an email goes out; a
 * person looks and decides (scripts/shared.mjs). The copy stays until then: else anyone could
 * take anyone's tile away.
 */
export async function report(
	env: Env,
	tile: SharedTile,
	body: unknown,
	url: string,
	now = Date.now()
): Promise<void> {
	const said = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
	const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
	const reason = text(said.reason) as Reason;
	const note = text(said.note);
	const contact = text(said.contact);
	if (
		!REASONS.includes(reason) ||
		note.length > REPORT_LIMITS.note ||
		contact.length > REPORT_LIMITS.contact
	) {
		throw new ShareError(400, 'report_invalid', 'Choose a reason, and keep it short.');
	}
	await env.DB.prepare(
		'INSERT INTO reports (token, title, reason, note, contact, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	)
		.bind(tile.token, tile.title, reason, note, contact, now)
		.run();
	if (!env.EMAIL || !env.REPORTS_TO || !env.REPORTS_FROM) return;
	try {
		await env.EMAIL.send({
			to: env.REPORTS_TO,
			from: env.REPORTS_FROM,
			subject: `A shared tile was reported: ${reason}`,
			text: [
				url,
				`Title: ${tile.title}`,
				`Reason: ${reason}`,
				note && `They wrote: ${note}`,
				contact && `Answer to: ${contact}`,
				`To take it down: pnpm share:admin remove ${url}`
			]
				.filter(Boolean)
				.join('\n\n')
		});
	} catch (e) {
		// It is written down either way.
		console.error('[share] the email about a report was not sent', e);
	}
}
