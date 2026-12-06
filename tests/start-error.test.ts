import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ProgramError } from '../server/program.ts';
import { StartError, STOPPED, stoppedCode } from '../server/start-error.ts';

const failure = (code: string, path?: string) =>
	Object.assign(new Error(code), { code, ...(path ? { path } : {}) });

test('a stopped start is named by a code', () => {
	const data = '/home/someone/.local/share/tiles/data';
	assert.equal(stoppedCode(new StartError('data_in_use', 'x'), data), 'data_in_use');
	assert.equal(stoppedCode(new ProgramError('fetch_stalled', 'x'), data), 'fetch_stalled');
	assert.equal(stoppedCode(failure('ENOSPC', '/elsewhere'), data), 'disk_full');
	// the data folder itself, or a file in it, that cannot be made or written
	assert.equal(stoppedCode(failure('EACCES', data), data), 'data_folder');
	assert.equal(stoppedCode(failure('EROFS', join(data, 'pushed')), data), 'data_folder');
	// the same error elsewhere is not the folder's
	assert.equal(stoppedCode(failure('EACCES', '/usr/lib/tiles'), data), 'unknown');
	assert.equal(stoppedCode(failure('EACCES', `${data}-old`), data), 'unknown');
	assert.equal(stoppedCode(new Error('anything'), data), 'unknown');
	assert.equal(stoppedCode('a string', data), 'unknown');
});

test('the start page says what to do for every code the start can write', () => {
	const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
	const page = read('../src-tauri/fallback/index.html');
	const codes = [
		...read('../server/start-error.ts').matchAll(/\| '([a-z_]+)'/g),
		...read('../server/program.ts').matchAll(/\| '([a-z_]+)'/g)
	].map((match) => match[1]);
	assert.ok(codes.length >= 14, codes.join());
	const says = page.slice(
		page.indexOf('const SAYS = {'),
		page.indexOf('};', page.indexOf('const SAYS'))
	);
	for (const code of [...codes, 'unknown', 'no_folder', 'no_node', 'taken']) {
		const to = says.match(new RegExp(`\\b${code}: '([a-z_]+)'`));
		assert.ok(to, `the page maps ${code}`);
		// words in both languages
		assert.equal(page.split(`\t${to[1]}: [`).length - 1, 2, `words for ${to[1]}`);
	}
	// the line it looks for, and the shell's own words
	assert.ok(read('../server/start.ts').includes('`[start] ${STOPPED} ${stoppedCode(e, dataDir)}`'));
	assert.equal(STOPPED, 'stopped:');
	assert.ok(page.includes("line.startsWith('stopped: ')"));
	const shell = read('../src-tauri/src/lib.rs');
	for (const word of ['no_folder', 'no_node', 'taken', 'exited'])
		assert.ok(shell.includes(`"${word}"`), word);
});

test('only the bundled start page may start again or choose the data folder', () => {
	const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
	const capability = JSON.parse(read('../src-tauri/capabilities/start-page.json'));
	assert.equal(capability.remote, undefined, 'no address of the app reaches them');
	assert.deepEqual(capability.permissions, ['allow-start-again', 'allow-choose-data-folder']);
	// the commands need a permission at all, and each checks the page itself
	const build = read('../src-tauri/build.rs');
	assert.ok(build.includes('.commands(&["start_again", "choose_data_folder"])'));
	const shell = read('../src-tauri/src/lib.rs');
	assert.equal(shell.split('if !from_start_page(&webview)').length - 1, 1);
	assert.equal(shell.split('if from_start_page(&webview)').length - 1, 1);
	// and the title-bar capability, which the app's pages get, has none of it
	const bar = read('../src-tauri/capabilities/default.json');
	assert.ok(!bar.includes('start-again') && !bar.includes('choose-data-folder'));
});
