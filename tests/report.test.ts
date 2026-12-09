import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ERROR_CODES } from '../src/lib/errors.ts';
import {
	failureOf,
	logLines,
	REPORT_ADDRESS,
	REPORT_MAX,
	REPORT_PAGE,
	reportAnswer,
	reportPage,
	reportText,
	WHAT_MAX,
	withoutHome
} from '../src/lib/report.ts';
import { answerFor, reportSource, sendReport, setReportSource } from '../src/lib/server/report.ts';
import { endOf, LOG_NAME, reportOf } from '../server/report.ts';

/*
 * A report of a problem (docs/frame.md, Reporting a problem): what of a log it may carry, who is
 * handed log lines at all, what is sent when the person presses Send and what each answer to it
 * comes to, and that the places that name the page outside the app name the same one.
 */

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const failure = (ref: string, error: string, stack: string, path = '/t/abc') =>
	JSON.stringify({ ref, where: 'server', path, error, stack });

/** A log as a desktop app's server leaves it, with what a report must not carry. */
const LOG = [
	'[start] fetching the database program, once: 56 MB from github.com (precompiled-1)',
	'[start] the database program is kept in /Users/anna/.cache/convex/binaries/x/convex-local-backend',
	'[start] the database program is kept in C:\\Users\\Anna Example\\AppData\\Local\\convex\\backend.exe',
	'[start] starting the database',
	'Listening on http://127.0.0.1:47610',
	'2026-12-09T15:00:00Z INFO database: a line of the database, with a row: {"title":"Our plan"}',
	'(node:4242) ExperimentalWarning: something of Node',
	'[start] agents connect to http://localhost:47610/mcp (a token: Settings, Agents)',
	'[start] instance secret 0123456789abcdef',
	failure(
		'1a2b3c4d',
		'TypeError: Cannot read properties of undefined\nObject: {"title":"Our plan"}',
		'TypeError: Cannot read properties of undefined\nObject: {"title":"Our plan"}\n    at load (file:///home/anna/tiles/build/server/chunks/a.js:1:2)\n    at next (C:\\Users\\Anna Example\\tiles\\b.js:3:4)'
	),
	failure('5e6f7a8b', 'Error: the Bearer abc was refused', 'Error\n    at x (y.js:1:1)'),
	'{"ref":"not-hex!","error":"not a failure line"}',
	'{"level":"info","msg":"another program\'s JSON"}',
	'[start] open http://localhost:47610'
].join('\n');

test('a report carries the start lines and the failures of a log, and nothing else', () => {
	const lines = logLines(LOG, '/Users/anna');
	assert.deepEqual(lines, [
		'[start] fetching the database program, once: 56 MB from github.com (precompiled-1)',
		'[start] the database program is kept in ~/.cache/convex/binaries/x/convex-local-backend',
		'[start] the database program is kept in C:\\Users\\~\\AppData\\Local\\convex\\backend.exe',
		'[start] starting the database',
		'failure 1a2b3c4d (server) at /t/abc: TypeError: Cannot read properties of undefined',
		'    at load (file:///home/~/tiles/build/server/chunks/a.js:1:2)',
		'    at next (C:\\Users\\~\\tiles\\b.js:3:4)',
		'[start] open http://localhost:47610'
	]);
	const all = lines.join('\n');
	// no line of another program, nothing a tile holds, no account name, nothing that opens a door
	for (const not of [
		'database:',
		'Our plan',
		'anna',
		'Anna',
		'secret',
		'token',
		'Bearer',
		'Node'
	]) {
		assert.ok(!all.includes(not), not);
	}
});

test('lines and their number are capped, from the newest', () => {
	const many = Array.from({ length: 100 }, (_, i) => `[start] line ${i}`).join('\n');
	const lines = logLines(many, null);
	assert.equal(lines.length, 40);
	assert.equal(lines.at(-1), '[start] line 99');
	assert.equal(lines[0], '[start] line 60');
	const long = logLines(`[start] ${'x'.repeat(2000)}`, null);
	assert.equal(long[0].length, 400);
	assert.ok(long[0].endsWith('…'));
	// a stack is cut to its first lines
	const deep = failure(
		'0000aaaa',
		'Error: deep',
		['Error: deep', ...Array.from({ length: 30 }, (_, i) => `    at f${i} (a.js:1:1)`)].join('\n')
	);
	assert.equal(logLines(deep, null).length, 9);
});

test("a path loses the account's name, whichever system wrote it", () => {
	assert.equal(withoutHome('/Users/anna/Library/x', null), '/Users/~/Library/x');
	assert.equal(withoutHome('/home/anna/.local/share', null), '/home/~/.local/share');
	assert.equal(withoutHome('C:\\Users\\anna\\AppData', null), 'C:\\Users\\~\\AppData');
	assert.equal(withoutHome('file:///C:/Users/anna/x.js', null), 'file:///C:/Users/~/x.js');
	// a folder that is none of the usual ones is known from the server
	assert.equal(withoutHome('in /srv/people/anna/data', '/srv/people/anna'), 'in ~/data');
	assert.equal(withoutHome('D:/Profile/anna/x', 'D:\\Profile\\anna'), '~/x');
	assert.equal(withoutHome('/usr/lib/tiles/app', '/Users/anna'), '/usr/lib/tiles/app');
});

test('only a line the app wrote for a failure is read as one', () => {
	assert.equal(failureOf('[start] open'), null);
	assert.equal(failureOf('{broken'), null);
	assert.equal(failureOf('{"ref":"zzzzzzzz"}'), null);
	assert.equal(failureOf('{"ref":12345678}'), null);
	assert.deepEqual(failureOf(failure('1a2b3c4d', 'Error: x', 'Error: x', '/')), {
		ref: '1a2b3c4d',
		where: 'server',
		path: '/',
		error: 'Error: x',
		stack: 'Error: x'
	});
});

test('only a server the desktop app started hands out its system and its log', async () => {
	assert.equal(reportSource(), undefined);
	assert.deepEqual(await answerFor(), { state: 'off' });
	// a checkout and a host: no source, whatever lies in the data folder
	assert.equal(reportOf({}, '/nowhere'), undefined);
	assert.equal(reportOf({ TILES_APP: '' }, '/nowhere'), undefined);

	const data = mkdtempSync(join(tmpdir(), 'tiles-report-'));
	try {
		writeFileSync(join(data, LOG_NAME), `${LOG}\n`);
		const source = reportOf({ TILES_APP: '/usr/bin/tiles' }, data);
		assert.ok(source);
		setReportSource(source);
		const answer = await answerFor();
		assert.equal(answer.state, 'desktop');
		if (answer.state !== 'desktop') return;
		assert.match(answer.system, /^\w+ \w+ \S+, Node v\d+\./);
		assert.equal(answer.lines.at(-1), '[start] open http://localhost:47610');
		assert.ok(!answer.lines.join('\n').includes('Our plan'));
		// a log that is not there is no lines, not a failure
		rmSync(join(data, LOG_NAME));
		assert.deepEqual((await answerFor()).state, 'desktop');
		assert.deepEqual(((await answerFor()) as { lines: string[] }).lines, []);
		// and a source that fails answers without lines
		assert.deepEqual(
			await answerFor(async () => {
				throw new Error('no');
			}),
			{ state: 'desktop', system: '', lines: [] }
		);
	} finally {
		setReportSource(undefined);
		rmSync(data, { recursive: true, force: true });
	}
});

test('the end of a log begins at a whole line', async () => {
	const data = mkdtempSync(join(tmpdir(), 'tiles-report-'));
	try {
		const path = join(data, LOG_NAME);
		writeFileSync(path, 'first line\nsecond line\nthird line\n');
		assert.equal(await endOf(path), 'first line\nsecond line\nthird line\n');
		assert.equal(await endOf(path, 16), 'third line\n');
		assert.equal(await endOf(join(data, 'none')), '');
	} finally {
		rmSync(data, { recursive: true, force: true });
	}
});

test('a page takes only an answer of the two kinds', () => {
	assert.deepEqual(reportAnswer({ state: 'off' }), { state: 'off' });
	assert.deepEqual(
		reportAnswer({ state: 'desktop', system: 'linux x64 6', lines: ['a', 3, 'b'] }),
		{
			state: 'desktop',
			system: 'linux x64 6',
			lines: ['a', 'b']
		}
	);
	for (const not of [
		null,
		'off',
		{},
		{ state: 'on' },
		{ state: 'desktop' },
		{ state: 'desktop', system: 1, lines: [] }
	]) {
		assert.equal(reportAnswer(not), null, JSON.stringify(not));
	}
});

test('the report says what it was made from, in each of its three cases', () => {
	const parts = {
		version: '0.0.5',
		commit: 'abc1234',
		window: 'Mozilla/5.0 (a window)',
		screen: '/(app)/t/[id]',
		failures: [] as string[]
	};
	const desktop = reportText({
		...parts,
		reference: '1a2b3c4d',
		server: {
			state: 'desktop',
			system: 'darwin arm64 24.1.0, Node v24.13.0',
			lines: ['[start] open']
		}
	});
	assert.equal(
		desktop,
		[
			'Tiles 0.0.5 (abc1234), the desktop app',
			'System: darwin arm64 24.1.0, Node v24.13.0',
			'Window: Mozilla/5.0 (a window)',
			'Screen: /(app)/t/[id]',
			'Reference: 1a2b3c4d',
			'',
			"The app's last lines:",
			'[start] open'
		].join('\n')
	);
	const off = reportText({ ...parts, server: { state: 'off' } });
	assert.ok(off.startsWith('Tiles 0.0.5 (abc1234), not the desktop app (a checkout or a host)\n'));
	assert.ok(off.endsWith('No log lines: only the desktop app hands them to its own window.'));
	assert.ok(!off.includes('System:'));
	const silent = reportText({
		...parts,
		server: null,
		failures: [failure('9f9f9f9f', 'TypeError: in the window', 'TypeError\n    at a (b.js:1:1)')]
	});
	assert.ok(silent.startsWith('Tiles 0.0.5 (abc1234), its server did not answer\n'));
	assert.ok(
		silent.includes(
			'Failures in this window:\nfailure 9f9f9f9f (server) at /t/abc: TypeError: in the window'
		)
	);
});

test('a report is never longer than it may be sent, and says what it left out', () => {
	const line = (n: number) => `[start] line ${n} `.padEnd(400, 'x');
	const many = (count: number) => Array.from({ length: count }, (_, n) => line(n));
	const parts = {
		version: '0.0.5',
		commit: 'abc1234',
		window: 'w'.repeat(900),
		screen: '/(app)/t/[id]',
		reference: '1a2b3c4d',
		failures: [] as string[]
	};
	// As long as a log's end can be: every line at its cap, as many as a page takes.
	const full = reportText({
		...parts,
		server: { state: 'desktop', system: 'linux x64', lines: many(360) },
		failures: Array.from({ length: 40 }, (_, n) =>
			failure(
				n.toString(16).padStart(8, '0'),
				'E'.repeat(900),
				Array.from({ length: 12 }, () => `    at ${'f'.repeat(600)}`).join('\n')
			)
		)
	});
	assert.ok(full.length <= REPORT_MAX, `${full.length} characters`);
	assert.ok(full.length > REPORT_MAX - 500, 'and it uses the room it has');
	// the newest lines are the ones kept, and both parts say how many gave way
	assert.ok(full.endsWith(line(359)));
	assert.equal(full.match(/^\(\d+ earlier lines left out\)$/gm)?.length, 2);
	const log = full.slice(full.indexOf("The app's last lines:"));
	const left = Number(/^\((\d+) earlier lines left out\)$/m.exec(log)?.[1]);
	assert.equal(log.split('\n').length - 2, 360 - left, 'the count is of the lines that are gone');
	// one that fits is whole, with no such line
	const short = reportText({
		...parts,
		server: { state: 'desktop', system: 'linux x64', lines: many(20) }
	});
	assert.ok(!short.includes('left out'));
	assert.ok(short.includes(line(0)));
});

/** The site, as a stand-in: keeps what it was asked and answers as it was told to. */
function site(answer: () => Response | Promise<Response> = () => Response.json({ sent: true })) {
	const asked: { url: string; init: RequestInit }[] = [];
	const fetcher = (async (url: string, init: RequestInit) => {
		asked.push({ url, init });
		return answer();
	}) as typeof fetch;
	return { asked, fetcher };
}

/**
 * The body this app sends, letter for letter. The site's own tests hold the same one
 * (`fromTiles` in its tests/support.test.ts): change neither without the other, and the site's
 * only to accept more, because a copy somebody installed keeps sending this.
 */
const SENT = {
	product: 'tiles',
	version: '0.0.5',
	what: 'The board stayed empty after I opened it.',
	report:
		'Tiles 0.0.5 (abc1234), the desktop app\nSystem: linux x64\n\nThe app’s last lines:\n[start] open'
};

test('what is sent is the report as shown, what was written, the app and its version', async () => {
	const { asked, fetcher } = site();
	const answer = await sendReport(
		// what a page hands in; the app's name and version are never the page's to say
		{ what: ` ${SENT.what}\n`, report: SENT.report, product: 'other', version: '9', website: 'x' },
		'0.0.5',
		fetcher
	);
	assert.deepEqual(answer, { sent: true });
	assert.equal(asked.length, 1);
	assert.equal(asked[0].url, 'https://klementine.net/api/support');
	assert.equal(asked[0].url, REPORT_ADDRESS);
	assert.equal(asked[0].init.method, 'POST');
	assert.deepEqual(asked[0].init.headers, {
		'content-type': 'application/json',
		'user-agent': 'Tiles'
	});
	assert.equal(asked[0].init.body, JSON.stringify(SENT));
	assert.ok(asked[0].init.signal instanceof AbortSignal, 'the wait has an end');

	// an address to answer is a fifth field, and only when one was given
	const withAddress = site();
	await sendReport({ ...SENT, email: ' someone@example.com ' }, '0.0.5', withAddress.fetcher);
	assert.equal(
		withAddress.asked[0].init.body,
		JSON.stringify({ ...SENT, email: 'someone@example.com' })
	);
	const without = site();
	await sendReport({ ...SENT, email: '  ' }, '0.0.5', without.fetcher);
	assert.equal(without.asked[0].init.body, JSON.stringify(SENT));
});

test('a report the site would refuse never leaves', async () => {
	const { asked, fetcher } = site();
	const code = async (input: unknown) => {
		const answer = await sendReport(input, '0.0.5', fetcher);
		return answer.sent ? 'sent' : `${answer.status} ${answer.code}`;
	};
	assert.equal(await code({ report: SENT.report }), '400 report_what_empty');
	assert.equal(await code({ what: '   ', report: SENT.report }), '400 report_what_empty');
	assert.equal(await code({ what: 7 }), '400 report_what_empty');
	assert.equal(await code(null), '400 report_what_empty');
	assert.equal(await code({ what: 'x'.repeat(WHAT_MAX + 1) }), '400 report_what_too_long');
	assert.equal(
		await code({ what: 'x', report: 'r'.repeat(REPORT_MAX + 1) }),
		'413 report_too_long'
	);
	assert.equal(await code({ what: 'x', email: 'nobody' }), '400 email_invalid');
	assert.equal(await code({ what: 'x', email: `${'a'.repeat(250)}@b.io` }), '400 email_invalid');
	assert.equal(asked.length, 0);
	// at their lengths both go
	assert.equal(await code({ what: 'x'.repeat(WHAT_MAX), report: 'r'.repeat(REPORT_MAX) }), 'sent');
	assert.equal(asked.length, 1);
});

test('each answer of the site comes to one of this app’s codes, and an unknown one to „not sent“', async () => {
	const said = async (answer: () => Response | Promise<Response>) => {
		const result = await sendReport(SENT, '0.0.5', site(answer).fetcher);
		return result.sent ? 'sent' : `${result.status} ${result.code}`;
	};
	const problem = (status: number, code: string) => () =>
		Response.json({ code, detail: 'words' }, { status });
	// the codes this app has words of its own for
	assert.equal(await said(problem(400, 'support_what_empty')), '400 report_what_empty');
	assert.equal(await said(problem(400, 'support_what_too_long')), '400 report_what_too_long');
	assert.equal(await said(problem(413, 'support_report_too_long')), '413 report_too_long');
	assert.equal(await said(problem(400, 'email_invalid')), '400 email_invalid');
	assert.equal(await said(problem(429, 'support_rate_limited')), '429 report_busy');
	// every other answer is one case: the site's remaining codes, a code it gets later, a page
	// that is not there (a site that was not updated yet), no JSON, no answer, none in time
	for (const other of [
		problem(502, 'support_not_sent'),
		problem(503, 'support_unavailable'),
		problem(400, 'support_product_invalid'),
		problem(400, 'support_request_invalid'),
		problem(405, 'method_not_allowed'),
		problem(400, 'support_something_new'),
		problem(429, 'something_of_the_network'),
		() => new Response('Not found', { status: 404 }),
		() => new Response('<html>sign in to this network</html>', { status: 200 }),
		() => Response.json({ sent: false }),
		() => Response.json(null, { status: 500 }),
		() => Promise.reject(new TypeError('fetch failed')),
		() => Promise.reject(new DOMException('took too long', 'TimeoutError'))
	]) {
		assert.equal(await said(other), '502 report_not_sent');
	}
	assert.equal(await said(() => Response.json({ sent: true })), 'sent');
});

test('every code a send can answer has its words, in both languages', () => {
	const route = read('../src/routes/api/report/+server.ts');
	const sender = read('../src/lib/server/report.ts');
	const codes = [
		'unauthenticated',
		'body_invalid',
		'report_what_empty',
		'report_what_too_long',
		'report_too_long',
		'email_invalid',
		'report_busy',
		'report_not_sent'
	] as const;
	for (const code of codes) {
		assert.ok(ERROR_CODES.includes(code), `${code} is one of the app's codes`);
		assert.ok(`${route}${sender}`.includes(`'${code}'`), `${code} is answered somewhere`);
		for (const language of ['en', 'de']) {
			const words = JSON.parse(read(`../messages/${language}.json`)) as Record<string, string>;
			assert.ok(words[`err_${code}`], `err_${code} in ${language}`);
		}
	}
	// and no code is answered that is not in that list
	const answered = new Set(
		[...`${route}${sender}`.matchAll(/refused?\(\s*'([a-z_]+)'/g)].map((found) => found[1])
	);
	assert.deepEqual([...answered].sort(), [...codes].sort());
	// only someone signed in sends, and only JSON is read
	assert.ok(route.includes("locals.viewer.kind === 'signed-out'"));
	assert.ok(route.includes(".startsWith('application/json')"));
	assert.ok(route.includes('sendReport(body, __APP_VERSION__)'), 'the version is the server’s');
});

test('every place that names the page outside the app names the same one', () => {
	assert.equal(REPORT_PAGE, 'https://klementine.net/support');
	assert.equal(reportPage('0.0.5'), 'https://klementine.net/support?product=tiles&version=0.0.5');
	// the form on GitHub stays, for whoever would rather open an issue (README)
	const form = read('../.github/ISSUE_TEMPLATE/bug.yml');
	assert.match(form, /^name: /m);
	assert.match(form, /^description: /m);
	// the desktop app's start page has no server to ask: its two keys ask the shell, which
	// opens its own copy of the address (with the app and its version named, as `reportPage`
	// writes it) and its own log; the page carries the address for where a key cannot open it,
	// says how to report in both languages and names the log, and only for stops that are
	// words it has
	const start = read('../src-tauri/fallback/index.html');
	const shell = read('../src-tauri/src/lib.rs');
	assert.ok(start.includes(`const REPORT_PAGE = '${REPORT_PAGE}';`));
	assert.ok(shell.includes(`const REPORT_PAGE: &str = "${REPORT_PAGE}";`));
	for (const version of ['0.0.5', '1.0.0-beta+7']) {
		assert.ok(shell.includes(`"${reportPage(version)}"`), `the shell's own test: ${version}`);
	}
	assert.ok(shell.includes('.open_url(report_page(&version), None::<&str>)'));
	for (const words of ['report:\n', "report_open: '", "report_show: '"])
		assert.equal(start.split(`\t${words}`).length - 1, 2, `${words.trim()} in both languages`);
	assert.ok(
		start.includes(`what the file ${LOG_NAME} says.`) &&
			start.includes(`was in der Datei ${LOG_NAME} steht.`)
	);
	assert.ok(!/github/i.test(start), 'the start page sends nobody to GitHub');
	assert.ok(start.includes("['report-open', 'open_report_form', 'report-page']"));
	assert.ok(start.includes("['report-show', 'show_log', 'report-log']"));
	assert.ok(start.includes('await invoke(command)'), 'a key hands the shell nothing');
	const reported = /const REPORTED = \[([^\]]+)\]/.exec(start)?.[1].match(/[a-z_]+/g) ?? [];
	assert.ok(reported.length > 0);
	for (const stop of reported) {
		assert.equal(start.split(`\t${stop}: [`).length - 1, 2, `the page has words for ${stop}`);
	}
	assert.ok(read('../README.md').includes(REPORT_PAGE));
	// and the log the report reads is the one the desktop app writes, and shows
	assert.ok(shell.includes(`.join("${LOG_NAME}")`));
});
