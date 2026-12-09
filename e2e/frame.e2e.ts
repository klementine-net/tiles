import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { expect, test, type Locator, type WebSocketRoute } from '@playwright/test';
import {
	chooseFile,
	content,
	deleteForGood,
	failOnPageErrors,
	find,
	home,
	name,
	openFind,
	openTileMenu,
	rail,
	run,
	saved,
	startDocument,
	startTile,
	trashFromPage,
	trashRow
} from './_lib.ts';

/*
 * The frame's paths, as a person takes them: ⌘K (find, start, go), the rail (pins, projects,
 * hiding it, its width, dropping a tile on a project), a tile's Info, the Trash (restore,
 * delete for good), Settings (sections, appearance, shortcuts) and a tile's History (restore,
 * Undo). Each test makes what it needs under a name of its own and deletes it for good at the
 * end.
 */

failOnPageErrors();

const names = async (rows: Locator) => (await rows.allTextContents()).map((text) => text.trim());

test('⌘K starts a tile, then finds it by its title', async ({ page }) => {
	const title = name('Find me');
	await startDocument(page, title);

	await home(page);
	const dialog = await openFind(page);
	// Empty, it offers what was changed last, starting, and the places.
	await expect(dialog.getByText('Recent', { exact: true })).toBeVisible();
	await expect(dialog.getByRole('option', { name: 'New sheet' })).toBeVisible();
	await expect(dialog.getByRole('option', { name: /Trash/ })).toBeVisible();
	await dialog.getByPlaceholder('Find a tile, a folder or an action').fill(`Find me ${run}`);
	await dialog
		.getByRole('option', { name: new RegExp(title) })
		.first()
		.click();
	await page.waitForURL(/\/a\//);
	await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('⌘K goes to places: Trash, then Settings', async ({ page }) => {
	await home(page);
	let dialog = await openFind(page);
	await dialog.getByPlaceholder('Find a tile, a folder or an action').fill('trash');
	await dialog.getByRole('option', { name: /Trash/ }).click();
	await expect(page).toHaveURL(/\/trash$/);
	dialog = await openFind(page);
	await dialog.getByPlaceholder('Find a tile, a folder or an action').fill('settings');
	await dialog.getByRole('option', { name: /Settings/ }).click();
	await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
});

test('a pinned tile sits in the rail until it is unpinned', async ({ page }) => {
	const title = name('Pinned');
	await startDocument(page, title);
	await openTileMenu(page, title);
	await page.getByRole('menuitem', { name: 'Pin to sidebar' }).click();
	// The rail lists it among the tiles too: the pinned ones are a list of their own.
	const pinned = rail(page)
		.getByRole('list', { name: 'Pinned' })
		.getByRole('link', { name: title });
	await expect(pinned).toBeVisible();
	await expect(pinned).toHaveAttribute('aria-current', 'page');

	await openTileMenu(page, title);
	await page.getByRole('menuitem', { name: 'Unpin from sidebar' }).click();
	await expect(pinned).toHaveCount(0);

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('the tile menu is the same on its row in the rail and on its name; a double click renames', async ({
	page
}) => {
	const title = name('Railed');
	const renamed = name('Railed again');
	const again = name('Railed thrice');
	await startDocument(page, title);
	const foot = page.locator('footer.bar');
	const row = rail(page).getByRole('link', { name: title });

	// The open tile's ⋯ key shows on its row; a right-click on the row opens the same menu.
	await expect(rail(page).getByRole('button', { name: `Actions for ${title}` })).toHaveCSS(
		'opacity',
		'1'
	);
	await row.click({ button: 'right' });
	const fromRow = await names(page.getByRole('menu').getByRole('menuitem'));
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toHaveCount(0);
	const menu = await openTileMenu(page, title);
	expect(await names(menu.getByRole('menuitem'))).toEqual(fromRow);
	await page.keyboard.press('Escape');

	// A double click on the row renames it; so does one on its name in the bar.
	await row.dblclick();
	let naming = page.getByRole('dialog', { name: 'Rename' });
	await naming.getByLabel('Title').fill(renamed);
	await naming.getByRole('button', { name: 'Save' }).click();
	await expect(rail(page).getByRole('link', { name: renamed })).toBeVisible();
	await expect(foot.getByText(renamed, { exact: true })).toBeVisible();
	await foot.getByText(renamed, { exact: true }).dblclick();
	naming = page.getByRole('dialog', { name: 'Rename' });
	await naming.getByLabel('Title').fill(again);
	await naming.getByRole('button', { name: 'Save' }).click();
	await expect(foot.getByText(again, { exact: true })).toBeVisible();

	// Moved to the trash from its row in the rail while it is open: its page leaves, as it does
	// from the menu on its name.
	await rail(page)
		.getByRole('button', { name: `Actions for ${again}` })
		.click();
	await page.getByRole('menuitem', { name: 'Move to trash' }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/a/'));
	await deleteForGood(page, again);
});

test('Info beside a tile says who made it, and closes', async ({ page }) => {
	const title = name('Info');
	await startDocument(page, title);
	const key = page.getByRole('button', { name: 'Info', exact: true });
	await key.click();
	const panel = page.getByRole('complementary', { name: 'Info' });
	await expect(panel.getByText('Made by')).toBeVisible();
	await expect(panel.getByText('Document', { exact: true })).toBeVisible();
	await expect(key).toHaveAttribute('aria-pressed', 'true');
	await panel.getByRole('button', { name: 'Close info' }).click();
	await expect(panel).toBeHidden();
	await expect(key).toHaveAttribute('aria-pressed', 'false');

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('the rail hides and comes back, and keeps its width', async ({ page }) => {
	await home(page);
	await page.keyboard.press('Control+\\');
	await expect(rail(page)).toBeHidden();
	const show = page.getByRole('button', { name: 'Show sidebar' });
	await expect(show).toBeVisible();
	await page.reload();
	await expect(show).toBeVisible();
	await show.click();
	await expect(rail(page)).toBeVisible();

	const edge = page.getByRole('separator', { name: 'Sidebar width' });
	await edge.focus();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await expect(edge).toHaveAttribute('aria-valuenow', '248');
	await page.reload();
	await expect(page.getByRole('separator', { name: 'Sidebar width' })).toHaveAttribute(
		'aria-valuenow',
		'248'
	);
	await page.getByRole('separator', { name: 'Sidebar width' }).dblclick();
	await expect(page.getByRole('separator', { name: 'Sidebar width' })).toHaveAttribute(
		'aria-valuenow',
		'216'
	);
});

test('a tile dragged onto a project in the rail is filed there, with Undo', async ({ page }) => {
	const title = name('Dragged');
	const project = name('Project');
	await startDocument(page, title);

	await home(page);
	await rail(page).getByRole('button', { name: 'New folder' }).click();
	await page.getByRole('dialog', { name: 'New folder' }).getByLabel('Name').fill(project);
	await page.getByRole('button', { name: 'Create folder' }).click();
	await page.waitForURL(/\/p\//);

	await home(page);
	const main = page.getByRole('main');
	const row = main.getByRole('link', { name: title, exact: true });
	await row.dragTo(rail(page).getByRole('link', { name: project }));
	await expect(page.getByText(`Filed in ${project}`)).toBeVisible();
	await rail(page).getByRole('link', { name: project }).click();
	await expect(main.getByRole('link', { name: title, exact: true })).toBeVisible();

	// Clean up: the project, then the tile.
	await page.getByRole('button', { name: 'Actions for this folder' }).click();
	await page.getByRole('menuitem', { name: 'Remove folder' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Remove folder' }).click();
	await page.waitForURL((url) => url.pathname === '/');
	await main.getByRole('link', { name: title, exact: true }).click();
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('All tiles lists every tile, one kind at a time; a folder opens in the rail to what is filed in it', async ({
	page
}) => {
	test.setTimeout(60_000);
	const doc = name('Listed document');
	const sheet = name('Listed sheet');
	const folder = name('Folder');
	await startDocument(page, doc);
	await startTile(page, 'sheet', sheet);

	// Home shows what changed last and leads to all of them; so does the rail.
	await home(page);
	const main = page.getByRole('main');
	await expect(main.getByRole('heading', { name: 'Folders' })).toHaveCount(0);
	await main.getByRole('link', { name: 'All tiles' }).click();
	await page.waitForURL(/\/tiles$/);
	await expect(page.getByRole('heading', { level: 1, name: 'All tiles' })).toBeVisible();
	await expect(rail(page).getByRole('link', { name: 'All tiles' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(main.getByRole('link', { name: doc, exact: true })).toBeVisible();
	await expect(main.getByRole('link', { name: sheet, exact: true })).toBeVisible();

	// One kind at a time; the choice is in the address, so a reload keeps it.
	const kinds = page.getByRole('radiogroup', { name: 'Kind of tile' });
	await expect(kinds.getByRole('radio')).toHaveText([
		'All',
		'Documents',
		'Sheets',
		'Boards',
		'Slides',
		'Dashboards',
		'Pages',
		'Kanbans'
	]);
	await kinds.getByRole('radio', { name: 'Sheets' }).click();
	await page.waitForURL(/\/tiles\?kind=sheet$/);
	await expect(main.getByRole('link', { name: sheet, exact: true })).toBeVisible();
	await expect(main.getByRole('link', { name: doc, exact: true })).toHaveCount(0);
	await page.reload();
	await expect(kinds.getByRole('radio', { name: 'Sheets' })).toHaveAttribute(
		'aria-checked',
		'true'
	);
	await expect(main.getByRole('link', { name: doc, exact: true })).toHaveCount(0);
	await kinds.getByRole('radio', { name: 'All' }).click();
	await page.waitForURL(/\/tiles$/);
	await expect(main.getByRole('link', { name: doc, exact: true })).toBeVisible();

	// The rail lists the tiles filed in no folder. A folder made there takes one dragged onto
	// it, and opens in place to what is filed in it; open stays open after a reload.
	await rail(page).getByRole('button', { name: 'New folder' }).click();
	await page.getByRole('dialog', { name: 'New folder' }).getByLabel('Name').fill(folder);
	await page.getByRole('button', { name: 'Create folder' }).click();
	await page.waitForURL(/\/p\//);
	const loose = rail(page).getByRole('link', { name: doc, exact: true });
	await expect(loose).toBeVisible();
	await loose.dragTo(rail(page).getByRole('link', { name: folder }));
	await expect(page.getByText(`Filed in ${folder}`)).toBeVisible();
	await expect(rail(page).getByRole('link', { name: doc, exact: true })).toHaveCount(0);
	const fold = rail(page).getByRole('button', { name: `Tiles in ${folder}` });
	await expect(fold).toHaveAttribute('aria-expanded', 'false');
	await fold.click();
	await expect(fold).toHaveAttribute('aria-expanded', 'true');
	const filed = rail(page).locator('.filed').getByRole('link', { name: doc, exact: true });
	await expect(filed).toBeVisible();
	await page.reload();
	await expect(filed).toBeVisible();
	await filed.click();
	await page.waitForURL(/\/a\//);
	await expect(filed).toHaveAttribute('aria-current', 'page');

	// Clean up: the tiles, then the folder.
	await trashFromPage(page, doc);
	await deleteForGood(page, doc);
	await rail(page).getByRole('link', { name: sheet, exact: true }).click();
	await trashFromPage(page, sheet);
	await deleteForGood(page, sheet);
	await rail(page).getByRole('link', { name: folder }).click();
	await expect(page.getByText('Nothing in this folder yet')).toBeVisible();
	await page.getByRole('button', { name: 'Actions for this folder' }).click();
	await page.getByRole('menuitem', { name: 'Remove folder' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Remove folder' }).click();
	await page.waitForURL((url) => url.pathname === '/');
});

test('the Trash restores a tile, and deletes one for good after asking', async ({ page }) => {
	const title = name('Trashed');
	await startDocument(page, title);
	await trashFromPage(page, title);

	await page.keyboard.press('g');
	await page.keyboard.press('t');
	await expect(page).toHaveURL(/\/trash$/);
	const row = trashRow(page, title);
	await expect(row).toContainText('deleted for good in 30 days');
	await row.getByRole('button', { name: 'Restore' }).click();
	await expect(row).toHaveCount(0);
	await expect(page.getByText('Restored')).toBeVisible();
	await page.getByRole('button', { name: 'Open' }).click();
	await page.waitForURL(/\/a\//);

	await trashFromPage(page, title);
	await page.goto('/trash');
	await row.getByRole('button', { name: 'Delete for good' }).click();
	// Cancel keeps it.
	await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
	await expect(row).toBeVisible();
	await deleteForGood(page, title);
});

test('Settings: sections, appearance, and the keyboard shortcuts', async ({ page }) => {
	await home(page);
	await page.keyboard.press('g');
	await page.keyboard.press('s');
	const settings = page.getByRole('dialog', { name: 'Settings' });
	await expect(settings).toBeVisible();

	await settings.getByRole('button', { name: 'Dark' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(rail(page).getByRole('button', { name: 'Switch appearance' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await settings.getByRole('button', { name: 'System' }).click();
	await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
	await expect(settings.getByText(/^Version /)).toBeVisible();

	await settings.getByRole('button', { name: 'Keyboard shortcuts' }).click();
	await expect(settings.getByText('Find a tile or run an action')).toBeVisible();
	await expect(settings.getByText('Hide or show the sidebar')).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(settings).toBeHidden();
});

test('a copy nobody downloaded does not look for new versions', async ({ page }) => {
	// The development server is no downloaded copy: it answers `off` and asks nobody.
	const answered = page.waitForResponse('**/api/update');
	await home(page);
	expect(await (await answered).json()).toEqual({ state: 'off' });
	await rail(page).getByRole('button', { name: 'Settings' }).click();
	const settings = page.getByRole('dialog', { name: 'Settings' });
	await expect(settings.getByText(/^Version /)).toBeVisible();
	await expect(settings.getByText('Look for new versions')).toHaveCount(0);
	await expect(rail(page).getByText('New version')).toHaveCount(0);
	await page.keyboard.press('Escape');
});

test('a problem is reported in a dialog, from Settings and from ⌘K: the report is shown whole, and sent only on Send', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	// Nothing leaves this test: every send is answered here and never reaches the server, which
	// would send it on. A desktop app's answer to the report is handed in the same way.
	const sends: { type: string | undefined; body: Record<string, unknown> }[] = [];
	let answer: { status: number; json: unknown } = { status: 200, json: { sent: true } };
	let desktop = false;
	await page.route('**/api/report', (route) => {
		const request = route.request();
		if (request.method() === 'POST') {
			sends.push({ type: request.headers()['content-type'], body: request.postDataJSON() });
			return route.fulfill(answer);
		}
		if (!desktop) return route.fallback();
		return route.fulfill({
			json: {
				state: 'desktop',
				system: 'linux x64 6.8.0, Node v24.13.0',
				lines: ['[start] open http://localhost:47610']
			}
		});
	});
	await home(page);
	await rail(page).getByRole('button', { name: 'Settings' }).click();
	const settings = page.getByRole('dialog', { name: 'Settings' });
	const key = settings.getByRole('button', { name: 'Report a problem' });
	const report = page.getByRole('dialog', { name: 'Report a problem' });
	await expect(report).toHaveCount(0);

	// The key opens the dialog over Settings, the caret in „What happened“. The development
	// server is no desktop app's: it hands out no line of its log, and the report says so.
	const answered = page.waitForResponse('**/api/report');
	await key.click();
	expect(await (await answered).json()).toEqual({ state: 'off' });
	const what = report.getByLabel('What happened');
	await expect(what).toBeFocused();
	await expect(report).toContainText(/Tiles \d+\.\d+\.\d+ \(\w+\), not the desktop app/);
	await expect(report).toContainText('No log lines');
	await expect(report).toContainText('Screen: /');

	// It is a layer of its own: a press and typing in it leave Settings open under it, and one
	// Escape closes it alone. What was written is there at the next opening.
	await what.fill('Kept for later.');
	await report.locator('code').first().click();
	await page.keyboard.press('Escape');
	await expect(report).toBeHidden();
	await expect(settings).toBeVisible();

	// A desktop app's server: its part is handed in, and the report carries it.
	desktop = true;
	await key.click();
	await expect(what).toHaveValue('Kept for later.');
	await what.fill('');
	await expect(report).toContainText(/Tiles \d+\.\d+\.\d+ \(\w+\), the desktop app/);
	await expect(report).toContainText('System: linux x64 6.8.0, Node v24.13.0');
	await expect(report).toContainText('[start] open http://localhost:47610');
	const shown = (await report.locator('code').first().innerText()).trim();

	// Showing it sent nothing. Neither does Send with nothing written: the field says so.
	const send = report.getByRole('button', { name: 'Send report' });
	await send.click();
	await expect(report.getByText('Say what happened first.')).toBeVisible();
	await expect(what).toBeFocused();
	expect(sends).toHaveLength(0);

	// A send that does not go through says so and names the page outside the app, to copy.
	await what.fill('The board stayed empty.');
	answer = { status: 502, json: { code: 'report_not_sent', detail: 'x' } };
	await send.click();
	await expect(report.getByRole('alert')).toHaveText(
		'The report wasn’t sent. Try again, or send it from the page below.'
	);
	expect(sends).toHaveLength(1);
	const copy = report.getByRole('button', { name: 'Copy', exact: true });
	await copy.first().click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
		/^Tiles .*, the desktop app\nSystem: linux x64 6\.8\.0, Node v24\.13\.0\nWindow: /
	);
	// The first key says „Copied“ for a moment: the one that still says „Copy“ is the page's.
	await copy.last().click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
		/^https:\/\/klementine\.net\/support\?product=tiles&version=\d+\.\d+\.\d+$/
	);

	// Too many at once: waiting is the way, so no other page is named. A code nobody knows is
	// „not sent“ again.
	answer = { status: 429, json: { code: 'report_busy', detail: 'x' } };
	await send.click();
	await expect(report.getByRole('alert')).toHaveText(/^Too many reports at once\./);
	await expect(report.getByText(/klementine\.net\/support\?/)).toHaveCount(0);
	answer = { status: 418, json: { code: 'report_something_new', detail: 'x' } };
	await send.click();
	await expect(report.getByRole('alert')).toHaveText(
		'The report wasn’t sent. Try again, or send it from the page below.'
	);
	await expect(report.getByText(/klementine\.net\/support\?/)).toBeVisible();

	// An address that is none is said at its field, and what was written stays.
	const email = report.getByLabel('Your email, if you want an answer');
	await email.fill('nobody');
	answer = { status: 400, json: { code: 'email_invalid', detail: 'x' } };
	await send.click();
	await expect(
		report.getByText('That doesn’t look like an email address. Check it.')
	).toBeVisible();
	await expect(email).toBeFocused();
	await expect(what).toHaveValue('The board stayed empty.');

	// Sent: what was shown, what was written and the address, as JSON; then one line of thanks
	// in the form's place.
	await email.fill('someone@example.com');
	answer = { status: 200, json: { sent: true } };
	await send.click();
	await expect(report.getByRole('status')).toHaveText(
		'Thanks, your report is on its way. We’ll answer you by email.'
	);
	await expect(send).toHaveCount(0);
	expect(sends).toHaveLength(5);
	expect(sends[4].type).toContain('application/json');
	expect(sends[4].body).toEqual({
		what: 'The board stayed empty.',
		report: shown,
		email: 'someone@example.com'
	});
	// without an address none is sent along
	expect(Object.keys(sends[0].body).sort()).toEqual(['report', 'what']);

	// „Close“ leaves the dialog and not Settings.
	await report.getByRole('button', { name: 'Close' }).click();
	await expect(report).toBeHidden();
	await expect(settings).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(settings).toBeHidden();

	// From ⌘K, on any screen: the next report begins empty and names the screen it was asked on.
	desktop = false;
	await page.goto('/tiles');
	await expect(page.getByRole('heading', { level: 1, name: 'All tiles' })).toBeVisible();
	await expect(rail(page).getByRole('link', { name: 'All tiles' })).toBeVisible();
	const find = await openFind(page);
	await find.getByPlaceholder('Find a tile, a folder or an action').fill('report');
	await find.getByRole('option', { name: 'Report a problem' }).click();
	await expect(report).toContainText('Screen: /(member)/tiles');
	await expect(what).toHaveValue('');
	await expect(email).toHaveValue('');
	await report.getByRole('button', { name: 'Cancel' }).click();
	await expect(report).toBeHidden();
	expect(sends).toHaveLength(5);
});

test('the page that says something failed offers the report, which carries its reference', async ({
	page
}) => {
	// Nothing leaves this test: the dialog is opened and closed, and a send would be answered here.
	let sends = 0;
	await page.route('**/api/report', (route) => {
		if (route.request().method() !== 'POST') return route.fallback();
		sends += 1;
		return route.fulfill({ status: 200, json: { sent: true } });
	});
	await home(page);
	// A page change whose data the server answers with a failure, as after a load that threw.
	await page.route('**/tiles/__data.json*', (route) =>
		route.fulfill({
			json: {
				type: 'data',
				nodes: [
					{ type: 'skip' },
					{ type: 'error', status: 500, error: { message: 'Internal Error', id: 'abc12345' } },
					null
				]
			}
		})
	);
	await rail(page).getByRole('link', { name: 'All tiles' }).click();
	const failed = page.getByRole('alert').filter({ hasText: 'Something went wrong' });
	await expect(failed).toContainText('Reference: abc12345');

	await failed.getByRole('button', { name: 'Report a problem' }).click();
	const report = page.getByRole('dialog', { name: 'Report a problem' });
	await expect(report.getByLabel('What happened')).toBeFocused();
	await expect(report).toContainText('Screen: /(member)/tiles');
	await expect(report).toContainText('Reference: abc12345');
	await report.getByRole('button', { name: 'Cancel' }).click();
	await expect(report).toBeHidden();
	expect(sends).toBe(0);
});

test('the server reads a report only as JSON and with something written, before it sends', async ({
	page
}) => {
	// Only requests it refuses before it sends anything on: a send that passed would be real.
	await home(page);
	const empty = await page.request.post('/api/report', { data: { what: '  ', report: 'x' } });
	expect(empty.status()).toBe(400);
	expect((await empty.json()).code).toBe('report_what_empty');
	const form = await page.request.post('/api/report', { form: { what: 'x' } });
	expect(form.status()).toBe(400);
	expect((await form.json()).code).toBe('body_invalid');
	const text = await page.request.post('/api/report', {
		headers: { 'content-type': 'text/plain' },
		data: '{"what":"x"}'
	});
	expect(text.status()).toBe(400);
	expect((await text.json()).code).toBe('body_invalid');
	const list = await page.request.post('/api/report', { data: [] });
	expect(list.status()).toBe(400);
	expect((await list.json()).code).toBe('body_invalid');
});

test('a newer version: marked on the rail, said in Settings with its link, and the looking turned off', async ({
	page,
	context
}) => {
	// The server's answer is handed in: no test asks GitHub.
	let asks = 0;
	await page.route('**/api/update', (route) => {
		asks++;
		return route.fulfill({ json: { state: 'newer', latest: '99.0.0' } });
	});
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await home(page);
	const key = rail(page).getByRole('button', { name: 'Settings' });
	await expect(key.getByText('New version')).toBeAttached();

	await key.click();
	const settings = page.getByRole('dialog', { name: 'Settings' });
	await expect(settings.getByText(/^Version 99\.0\.0 is out\./)).toBeVisible();
	await settings.getByRole('button', { name: 'Copy link' }).click();
	await expect(settings.getByRole('button', { name: 'Copied' })).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		'https://github.com/klementine-net/tiles/releases/latest'
	);

	// Turned off: the line and the mark go, and after a reload no page asks the server.
	await settings.getByRole('button', { name: 'Off', exact: true }).click();
	await expect(settings.getByText(/is out/)).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(settings).toBeHidden();
	await expect(key.getByText('New version')).toHaveCount(0);
	const before = asks;
	await page.reload();
	await expect(rail(page).getByRole('link', { name: 'All tiles' })).toBeVisible();
	expect(asks).toBe(before);

	// It is still offered while it is off, and turned on again it asks at once.
	await rail(page).getByRole('button', { name: 'Settings' }).click();
	await expect(settings.getByRole('button', { name: 'Off', exact: true })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await settings.getByRole('button', { name: 'On', exact: true }).click();
	await expect(settings.getByText(/^Version 99\.0\.0 is out\./)).toBeVisible();
	expect(asks).toBe(before + 1);
	await page.keyboard.press('Escape');
});

test('⌘K closed in place gives the focus back to the key that opened it', async ({ page }) => {
	await home(page);
	const search = rail(page).getByRole('button', { name: 'Search' });
	await search.click();
	await expect(find(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(find(page)).toBeHidden();
	await expect(search).toBeFocused();
});

test('⌘K closes on its own key, and opens again while it fades out', async ({ page }) => {
	await home(page);
	const dialog = await openFind(page);
	const field = dialog.getByPlaceholder('Find a tile, a folder or an action');
	await field.fill('trash');
	await page.keyboard.press('Control+k');
	await expect(dialog).toBeHidden();
	// open, close, and open again before the fade is over
	await page.keyboard.press('Control+k');
	await page.keyboard.press('Control+k');
	await page.keyboard.press('Control+k');
	await expect(dialog).toBeVisible();
	await expect(field).toBeFocused();
	await expect(field).toHaveValue('');
});

test('a tile dropped on the Trash goes there, and Undo brings it back', async ({ page }) => {
	const title = name('Dropped');
	await startDocument(page, title);
	await home(page);
	// From the list on Home; it leaves the rail's tiles with it, and comes back to both.
	const row = page.getByRole('main').getByRole('link', { name: title, exact: true });
	const inRail = rail(page).getByRole('link', { name: title, exact: true });
	await expect(inRail).toBeVisible();
	await row.dragTo(rail(page).getByRole('link', { name: 'Trash' }));
	const toast = page.locator('[data-slot="toaster-item"]').filter({ hasText: title });
	await expect(toast).toContainText('In the trash');
	await expect(row).toHaveCount(0);
	await expect(inRail).toHaveCount(0);
	await toast.getByRole('button', { name: 'Undo' }).click();
	await expect(row).toBeVisible();
	await expect(inRail).toBeVisible();

	await row.click();
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('Empty trash asks first, naming how many go; Cancel keeps them', async ({ page }) => {
	const title = name('Emptied');
	await startDocument(page, title);
	await trashFromPage(page, title);
	await page.goto('/trash');
	await page.getByRole('button', { name: 'Empty trash' }).click();
	const confirm = page.getByRole('dialog', { name: 'Empty the trash?' });
	await expect(confirm).toContainText(/deleted for good/);
	// Not confirmed here: it would empty this workspace's whole trash, not only this test's tile
	// (convex/places.test.ts proves what confirming does).
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(trashRow(page, title)).toBeVisible();
	await deleteForGood(page, title);
});

test('a lost connection is said until it is back', async ({ page }) => {
	let offline = false;
	const sockets: WebSocketRoute[] = [];
	// The database's socket: on its own port in development, under the app's address when the
	// database runs beside the app (server/start.ts).
	await page.routeWebSocket(/\/api\/[\d.]+\/sync$/, (ws) => {
		if (offline) return void ws.close();
		ws.connectToServer();
		sockets.push(ws);
	});
	await home(page);
	offline = true;
	for (const ws of sockets) await ws.close();
	await expect(page.getByText(/^No connection/)).toBeVisible({ timeout: 15_000 });
	offline = false;
	await expect(page.getByText('Back online')).toBeVisible({ timeout: 40_000 });
	await expect(page.getByText(/^No connection/)).toBeHidden();
});

test('the line at the foot says „Saving“ once while someone writes, and no alarm with a slow server', async ({
	page
}) => {
	test.setTimeout(60_000);
	// Every answer of the database comes a quarter of a second late, so while someone writes
	// there is always a letter on its way.
	await page.routeWebSocket(/\/api\/[\d.]+\/sync$/, (ws) => {
		const server = ws.connectToServer();
		server.onMessage((message) => setTimeout(() => ws.send(message), 250));
	});
	const title = name('Writing');
	await startDocument(page, title);
	await page.locator('[data-slot="editor-textbox"]').click();
	await page.evaluate(() => {
		const said: string[] = [];
		Object.assign(window, { said });
		const look = () => {
			const line = document.querySelector('.state')?.textContent?.trim() ?? '';
			if (line !== said.at(-1)) said.push(line);
			requestAnimationFrame(look);
		};
		look();
	});
	// Longer than the five seconds after which a save that does not go through is said.
	await page.keyboard.type(
		'The quick brown fox jumps over the lazy dog, and then again. '.repeat(2),
		{
			delay: 60
		}
	);
	await saved(page);
	const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
	expect(said).toHaveLength(3);
	expect(said[1]).toBe('Saving');
	expect(said[2]).toMatch(/^Changed by /);

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

/**
 * Keeps the tile as it is now as a version (history:keep): a session ends only after quiet
 * minutes. It asks the development database (.env.local) unless the run names another one:
 * E2E_CONVEX_ENV_FILE is the `convex.env` in the data folder of a self-contained server.
 */
function keepVersion(id: string) {
	const bin = dirname(process.execPath);
	const database = process.env.E2E_CONVEX_ENV_FILE
		? ['--env-file', process.env.E2E_CONVEX_ENV_FILE]
		: [];
	execFileSync(
		join(bin, 'npx'),
		['convex', 'run', 'history:keep', JSON.stringify({ artifactId: id }), ...database],
		{
			env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
			stdio: 'ignore'
		}
	);
}

for (const kind of ['document', 'sheet', 'slides'] as const) {
	test(`version history, ${kind}: a version comes back with Restore, holds, and Undo takes it back`, async ({
		page
	}) => {
		// Long by design: three reloads, a version kept by a command of its own and five
		// seconds of waiting for saves; half the default limit on a quiet machine.
		test.setTimeout(90_000);
		const title = name(`History ${kind}`);
		const id = await startTile(page, kind, title);
		const { read, write } = content[kind];
		// Read whole, not trimmed: a paragraph nobody wrote (an empty line an open document once
		// added beside a restored text) must fail this, not hide in the white space around it.
		const shows = (text: string) => expect.poll(() => read(page)).toBe(text);

		// Each value is on the server before the next step: it is there again after a reload.
		await write(page, 'First words');
		await saved(page);
		await page.reload();
		await shows('First words');
		keepVersion(id);
		await write(page, 'Second words');
		await saved(page);
		await page.reload();
		await shows('Second words');

		await page.locator('footer.bar').getByRole('button', { name: 'Version history' }).click();
		const panel = page.getByRole('complementary', { name: 'Version history' });
		const rows = panel.locator('[data-slot="item"]');
		await rows.first().getByRole('button', { name: 'Restore' }).click();
		await shows('First words');
		// It holds: the open editor does not write its older state back, now or after a reload.
		await page.waitForTimeout(3000);
		await shows('First words');
		await page.reload();
		await shows('First words');

		// What was there before the restore is a version of its own; restoring it says so,
		// and the toast's Undo goes back again.
		await rows
			.filter({ hasText: 'What was there before a restore' })
			.getByRole('button', { name: 'Restore' })
			.click();
		await shows('Second words');
		const toast = page
			.locator('[data-slot="toaster-item"]')
			.filter({ hasText: 'Version restored' });
		await toast.getByRole('button', { name: 'Undo' }).click();
		await shows('First words');

		await trashFromPage(page, title);
		await deleteForGood(page, title);
	});
}

test('a board keeps what is drawn on it', async ({ page }) => {
	const title = name('Board');
	await startTile(page, 'board', title);
	// empty: the canvas itself, with no words over it
	const shapes = page.locator('.kd-shape');
	await expect(page.getByRole('application', { name: 'Canvas' })).toBeVisible();
	await expect(shapes).toHaveCount(0);
	await expect(page.getByText('Nothing on this board yet', { exact: false })).toHaveCount(0);

	// A rectangle, dragged out with its tool: the engine draws it and the board saves it.
	await page.getByRole('radio', { name: 'Rectangle' }).click();
	const canvas = page.locator('.board');
	const box = (await canvas.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2 - 60);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 60, { steps: 8 });
	await page.mouse.up();
	await expect(shapes).toHaveCount(1);
	await saved(page);

	await page.reload();
	await expect(page.getByRole('radio', { name: 'Rectangle' })).toBeVisible();
	await expect(shapes).toHaveCount(1);

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('Import makes a tile from a file: Markdown from the band, CSV from ⌘K; another kind of file says why', async ({
	page
}) => {
	const title = name('Imported');
	await home(page);
	const band = page.getByRole('region', { name: 'New' });
	const importKey = band.getByRole('button', { name: 'Import' });

	// A file no kind opens: said under the band, and nothing is made.
	await chooseFile(page, () => importKey.click(), { name: 'budget.xlsx', text: 'PK' });
	await expect(band.getByRole('alert')).toContainText('can’t open this kind of file');
	await expect(page).toHaveURL(/\/$/);

	// Markdown becomes a document named after the file.
	await chooseFile(page, () => importKey.click(), {
		name: `${title}.md`,
		text: '## Plan\n\nFirst words of the file.\n'
	});
	await page.waitForURL(/\/a\/[a-z0-9]+$/);
	await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
	await expect(page.locator('[data-slot="editor-textbox"]')).toContainText(
		'First words of the file.'
	);
	await trashFromPage(page, title);
	await deleteForGood(page, title);

	// From ⌘K: a CSV as Excel writes it where the comma is the decimal sign becomes a sheet.
	const sheetTitle = name('Imported sheet');
	await home(page);
	const dialog = await openFind(page);
	await dialog.getByPlaceholder('Find a tile, a folder or an action').fill('import');
	await chooseFile(page, () => dialog.getByRole('option', { name: 'Import a file' }).click(), {
		name: `${sheetTitle}.csv`,
		text: 'Mehl;1,5\r\nButter;2\r\n'
	});
	await page.waitForURL(/\/a\/[a-z0-9]+$/);
	await expect(page.locator('[data-slot="command-dialog-overlay"]')).toHaveCount(0);
	await expect(content.sheet.a1(page)).toHaveText('Mehl');
	await expect(
		page.locator('[role="row"][aria-rowindex="1"] [role="gridcell"][aria-colindex="2"]').first()
	).toHaveText('1.5');
	await trashFromPage(page, sheetTitle);
	await deleteForGood(page, sheetTitle);
});

test('Copy link puts the tile’s address on the clipboard', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const title = name('Linked');
	const id = await startDocument(page, title);
	await openTileMenu(page, title);
	await page.getByRole('menuitem', { name: 'Copy link' }).click();
	await expect(
		page.locator('[data-slot="toaster-item"]').filter({ hasText: 'Link copied' })
	).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		new URL(`/a/${id}`, page.url()).href
	);

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('Copy prompt puts what to say to an agent about the tile on the clipboard: its kind, title and id', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const title = name('Prompted');
	const id = await startTile(page, 'sheet', title);
	await openTileMenu(page, title);
	await page.getByRole('menuitem', { name: 'Copy prompt' }).click();
	await expect(
		page.locator('[data-slot="toaster-item"]').filter({ hasText: 'Prompt copied' })
	).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		`Work on the sheet “${title}” in Tiles (id ${id}). It is already there: don’t make a new one.`
	);
	// The id is for the agent: it is on the clipboard, never on the screen.
	await expect(page.getByText(id, { exact: false })).toHaveCount(0);

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a project removed in another window says so in this one', async ({ page, context }) => {
	const project = name('Shared shelf');
	await home(page);
	await rail(page).getByRole('button', { name: 'New folder' }).click();
	await page.getByRole('dialog', { name: 'New folder' }).getByLabel('Name').fill(project);
	await page.getByRole('button', { name: 'Create folder' }).click();
	await rail(page).getByRole('link', { name: project }).click();
	await expect(page.getByText('Nothing in this folder yet')).toBeVisible();

	const other = await context.newPage();
	await other.goto(page.url());
	await other.getByRole('button', { name: 'Actions for this folder' }).click();
	await other.getByRole('menuitem', { name: 'Remove folder' }).click();
	await other.getByRole('dialog').getByRole('button', { name: 'Remove folder' }).click();
	await other.waitForURL((url) => url.pathname === '/');

	// This window learns it: the page says so, and the rail no longer lists it.
	await expect(page.getByText('This folder isn’t here')).toBeVisible();
	await expect(rail(page).getByRole('link', { name: project })).toHaveCount(0);
});

test('„Move to“ in the tile menu files a tile in a project and takes it out again, by keyboard and by pointer', async ({
	page
}) => {
	const title = name('Moved');
	const project = name('Shelf');
	await home(page);
	await rail(page).getByRole('button', { name: 'New folder' }).click();
	await page.getByRole('dialog', { name: 'New folder' }).getByLabel('Name').fill(project);
	await page.getByRole('button', { name: 'Create folder' }).click();
	await page.waitForURL(/\/p\//);
	await startDocument(page, title);
	const trail = page.getByRole('navigation', { name: 'Path' });

	// By keyboard: the ⋯ key on the open tile's row in the rail, its menu opened and steered
	// with the keys alone, into the project.
	await rail(page)
		.getByRole('button', { name: `Actions for ${title}` })
		.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(page.getByRole('menuitem', { name: 'Move to', exact: true })).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await expect(page.getByRole('menuitemradio', { name: 'No folder' })).toBeFocused();
	const shelf = page.getByRole('menuitemradio', { name: project });
	// The workspace may hold other folders (a run stopped before it cleaned up): down until this
	// one has the focus.
	for (let i = 0; i < 40 && !(await shelf.evaluate((el) => el === document.activeElement)); i++) {
		await page.keyboard.press('ArrowDown');
	}
	await expect(shelf).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(trail.getByRole('link', { name: project })).toBeVisible();

	// By pointer: a right-click on the tile's name in its bar, „Move to“, out of the project.
	await openTileMenu(page, title);
	await page.getByRole('menuitem', { name: 'Move to', exact: true }).click();
	await page.getByRole('menuitemradio', { name: 'No folder' }).click();
	await expect(trail.getByRole('link', { name: project })).toHaveCount(0);

	// Clean up: the tile, then the project.
	await trashFromPage(page, title);
	await deleteForGood(page, title);
	await rail(page).getByRole('link', { name: project }).click();
	await page.getByRole('button', { name: 'Actions for this folder' }).click();
	await page.getByRole('menuitem', { name: 'Remove folder' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Remove folder' }).click();
	await page.waitForURL((url) => url.pathname === '/');
});
