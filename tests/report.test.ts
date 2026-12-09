import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	failureOf,
	logLines,
	REPORT_PAGE,
	reportAnswer,
	reportText,
	withoutHome
} from '../src/lib/report.ts';
import { answerFor, reportSource, setReportSource } from '../src/lib/server/report.ts';
import { endOf, LOG_NAME, reportOf } from '../server/report.ts';

/*
 * A report of a problem (docs/frame.md, Reporting a problem): what of a log it may carry, who is
 * handed log lines at all, and that the places that name the form name the same one.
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

test('every place that names the form names the same one, and the form is there', () => {
	assert.equal(REPORT_PAGE, 'https://github.com/klementine-net/tiles/issues/new?template=bug.yml');
	const form = read('../.github/ISSUE_TEMPLATE/bug.yml');
	assert.match(form, /^name: /m);
	assert.match(form, /^description: /m);
	// the desktop app's start page has no server to ask: its two keys ask the shell, which
	// opens its own copy of the address and its own log; the page carries the address for
	// where a key cannot open it, says how to report in both languages and names the log,
	// and only for stops that are words it has
	const start = read('../src-tauri/fallback/index.html');
	const shell = read('../src-tauri/src/lib.rs');
	assert.ok(start.includes(`const REPORT_PAGE = '${REPORT_PAGE}';`));
	assert.ok(shell.includes(`const REPORT_PAGE: &str = "${REPORT_PAGE}";`));
	for (const words of ['report:\n', "report_open: '", "report_show: '"])
		assert.equal(start.split(`\t${words}`).length - 1, 2, `${words.trim()} in both languages`);
	assert.ok(
		start.includes(`the file ${LOG_NAME}.`) && start.includes(`die Datei ${LOG_NAME} hinzu.`)
	);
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
