/*
 * Looking after the shared copies, from the maintainer’s computer.
 *
 *   pnpm share:admin usage             how much is kept and used, and whether sharing is on
 *   pnpm share:admin reports           what people reported, newest first
 *   pnpm share:admin remove <link>     takes a copy down for everyone, after asking
 *   pnpm share:admin sharing off|on    takes no new copies, or takes them again
 *   pnpm share:admin pages off|on      shows no pages and takes none, or does again
 */
import { createInterface } from 'node:readline/promises';
import { NAME, wrangler } from './wrangler.mjs';

/** What stands in a statement is made here or checked below: never a person's own words. */
const sql = (command) =>
	JSON.parse(wrangler(['d1', 'execute', NAME, '--remote', '--json', '--command', command]))[0]
		.results;
const day = (at) => new Date(at).toISOString().slice(0, 10);

const [what, value] = process.argv.slice(2);
if (what === 'usage') {
	const [{ tiles, bytes }] = sql(
		`SELECT COUNT(*) AS tiles, COALESCE(SUM(size), 0) AS bytes FROM tiles WHERE expires_at > ${Date.now()}`
	);
	const [today] = sql(`SELECT uses FROM days WHERE day = '${day(Date.now())}'`);
	const [setting] = sql("SELECT value FROM settings WHERE key = 'sharing'");
	console.log(
		`${tiles} copies, ${(bytes / 1e9).toFixed(2)} GB. Opened or shared today: ${today?.uses ?? 0}. Sharing is ${setting?.value ?? 'on'}.`
	);
} else if (what === 'reports') {
	const reports = sql('SELECT * FROM reports ORDER BY created_at DESC LIMIT 100');
	for (const r of reports) {
		console.log(
			`\n${day(r.created_at)}  ${r.reason}  ${r.title}\nhttps://share.klementine.net/${r.token}`
		);
		if (r.note) console.log(`  ${r.note}`);
		if (r.contact) console.log(`  Answer to: ${r.contact}`);
	}
	if (reports.length === 0) console.log('Nothing was reported.');
} else if (what === 'remove') {
	const token = /(?:^|\/)([1-9A-HJ-NP-Za-km-z]{24})\/?$/.exec(value ?? '')?.[1];
	if (!token)
		throw new Error('Name the link: pnpm share:admin remove https://share.klementine.net/…');
	const [tile] = sql(`SELECT title, size, made_at FROM tiles WHERE token = '${token}'`);
	if (!tile) {
		console.log('There is nothing behind this link any more.');
	} else {
		const ask = createInterface({ input: process.stdin, output: process.stdout });
		const answer = await ask.question(
			`„${tile.title}“, ${(tile.size / 1e6).toFixed(1)} MB, shared ${day(tile.made_at)}. Take it down for good? (y/N) `
		);
		ask.close();
		if (answer.trim().toLowerCase() === 'y') {
			sql(`DELETE FROM tiles WHERE token = '${token}'`);
			sql(`DELETE FROM reports WHERE token = '${token}'`);
			wrangler(['r2', 'object', 'delete', `${NAME}/${token}`, '--remote', '--jurisdiction', 'eu'], {
				show: true
			});
			console.log('Gone.');
		}
	}
} else if ((what === 'sharing' || what === 'pages') && (value === 'on' || value === 'off')) {
	sql(
		`INSERT INTO settings (key, value) VALUES ('${what}', '${value}') ON CONFLICT (key) DO UPDATE SET value = '${value}'`
	);
	console.log(`${what === 'sharing' ? 'Sharing is' : 'Pages are'} ${value}.`);
} else {
	console.log('pnpm share:admin usage | reports | remove <link> | sharing on|off | pages on|off');
	process.exitCode = 1;
}
