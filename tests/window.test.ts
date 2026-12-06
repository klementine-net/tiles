import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { windowOf } from '../server/window.ts';
import { setShowWindow, showWindow } from '../src/lib/server/window.ts';

/*
 * How the server brings the desktop app's window forward: by running the app a second time on a
 * page. The app's side of it is src-tauri/src/background.rs, which has tests of its own.
 */

test('a server the desktop app did not start has no window', () => {
	assert.equal(windowOf({}), undefined);
	assert.equal(windowOf({ TILES_APP: '' }), undefined);
	assert.equal(showWindow(), undefined);
});

test(
	'the app is run with the page, and a failure is told',
	{ skip: process.platform === 'win32' },
	async () => {
		const dir = mkdtempSync(join(tmpdir(), 'tiles-window-'));
		try {
			const app = join(dir, 'app');
			writeFileSync(app, `#!/bin/sh\nprintf '%s|' "$@" > "${dir}/said"\n`);
			chmodSync(app, 0o755);
			const show = windowOf({ TILES_APP: app })!;
			await show('/a/abc');
			assert.equal(readFileSync(join(dir, 'said'), 'utf8'), '--show|/a/abc|');
			await assert.rejects(windowOf({ TILES_APP: join(dir, 'gone') })!('/'));
		} finally {
			rmSync(dir, { recursive: true });
		}
	}
);

test('the app finds the window its server put there', async () => {
	const pages: string[] = [];
	setShowWindow(async (page) => void pages.push(page));
	try {
		await showWindow()?.('/');
		assert.deepEqual(pages, ['/']);
	} finally {
		setShowWindow(undefined);
	}
	assert.equal(showWindow(), undefined);
});

test('the shell reads what the server writes: one word for both', () => {
	const shell = readFileSync(new URL('../src-tauri/src/background.rs', import.meta.url), 'utf8');
	assert.match(shell, /pub const SHOW: &str = "--show";/);
	const lib = readFileSync(new URL('../src-tauri/src/lib.rs', import.meta.url), 'utf8');
	assert.match(lib, /\.env\("TILES_APP",/);
});
