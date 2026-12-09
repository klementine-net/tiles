import { expect, test, type Page } from '@playwright/test';

/*
 * The desktop app's start page (src-tauri/fallback/index.html), opened as the file it is: no
 * server, no window of the app. The shell is a stand-in here that keeps what the page asks of
 * it, so these hold the page's side of reporting a stop: which command each key calls, that
 * nothing is handed in with it, and what stands there where nothing opened. What the shell
 * does with a command (the browser, the file manager) is not run here.
 */

const START = new URL('../src-tauri/fallback/index.html', import.meta.url).href;
const FORM = 'https://github.com/klementine-net/tiles/issues/new?template=bug.yml';
const LOG = '/a/place/server.log';

type Asked = { asked: unknown[][] };

/** The page with a shell that answers every command with `opened` and keeps what it was asked. */
async function withShell(page: Page, opened: boolean) {
	await page.addInitScript((opened) => {
		const asked: unknown[][] = [];
		const invoke = async (...all: unknown[]) => {
			asked.push(all);
			return opened;
		};
		const none = () => {};
		const win = { close: none, onResized: async () => none, isMaximized: async () => false };
		Object.assign(window, {
			asked,
			__TAURI__: { core: { invoke }, window: { getCurrentWindow: () => win } }
		});
	}, opened);
	await page.goto(START);
}

/** The shell's word that the server ended with this code in its log. */
const stopped = (page: Page, code: string) =>
	page.evaluate(
		([log, code]) =>
			(window as unknown as { say: (word: string, log: string, lines: string) => void }).say(
				'exited',
				log,
				`starting the database\nstopped: ${code}`
			),
		[LOG, code]
	);

const asked = (page: Page) => page.evaluate(() => (window as unknown as Asked).asked);

test('a stop nobody can settle has two keys, and each asks the shell with nothing handed in', async ({
	page
}) => {
	await withShell(page, true);
	await stopped(page, 'database_failed');
	await expect(page.getByRole('heading', { name: 'The database didn’t start' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
	await expect(page.getByText('add the file server.log')).toBeVisible();
	// keys, not an address and a path to carry somewhere by hand
	await expect(page.getByText(FORM)).toBeHidden();
	await expect(page.getByText(LOG)).toBeHidden();

	await page.getByRole('button', { name: 'Report on GitHub' }).click();
	await expect.poll(() => asked(page)).toEqual([['open_report_form']]);
	await page.getByRole('button', { name: 'Show the file' }).click();
	await expect.poll(() => asked(page)).toEqual([['open_report_form'], ['show_log']]);
	await expect(page.getByRole('button', { name: 'Show the file' })).toBeEnabled();
	await expect(page.getByText(FORM)).toBeHidden();
	await expect(page.getByText(LOG)).toBeHidden();
});

test('where the system opened nothing, the address and the path stand there instead', async ({
	page
}) => {
	await withShell(page, false);
	await stopped(page, 'unknown');
	await page.getByRole('button', { name: 'Report on GitHub' }).click();
	await expect(page.getByText(FORM)).toBeVisible();
	await expect(page.getByText(LOG)).toBeHidden();
	await page.getByRole('button', { name: 'Show the file' }).click();
	await expect(page.getByText(LOG)).toBeVisible();
	// the keys are still there to press again, and another stop begins without the two lines
	await expect(page.getByRole('button', { name: 'Report on GitHub' })).toBeEnabled();
	await stopped(page, 'setup_failed');
	await expect(page.getByRole('button', { name: 'Report on GitHub' })).toBeVisible();
	await expect(page.getByText(FORM)).toBeHidden();
	await expect(page.getByText(LOG)).toBeHidden();
});

test('a stop with something to do offers no report', async ({ page }) => {
	await withShell(page, true);
	await stopped(page, 'disk_full');
	await expect(page.getByRole('heading', { name: 'The disk is full' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Report on GitHub' })).toBeHidden();
	await expect(page.getByRole('button', { name: 'Show the file' })).toBeHidden();
});

test('in a plain browser, with no shell to ask, it names the address and the log’s place', async ({
	page
}) => {
	await page.goto(START);
	await stopped(page, 'database_failed');
	await expect(page.getByText(FORM)).toBeVisible();
	await expect(page.getByText(LOG)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Report on GitHub' })).toBeHidden();
	await expect(page.getByRole('button', { name: 'Try again' })).toBeHidden();
});

test.describe('in German', () => {
	test.use({ locale: 'de-DE' });

	test('the two keys say where they go', async ({ page }) => {
		await withShell(page, true);
		await stopped(page, 'database_failed');
		await expect(page.getByText('füge die Datei server.log hinzu')).toBeVisible();
		await page.getByRole('button', { name: 'Bei GitHub melden' }).click();
		await page.getByRole('button', { name: 'Datei zeigen' }).click();
		await expect.poll(() => asked(page)).toEqual([['open_report_form'], ['show_log']]);
	});
});
