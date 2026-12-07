import { expect, test, type Locator, type Page } from '@playwright/test';
import {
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
	startTile,
	trashFromPage,
	trashRow,
	writeSlide
} from './_lib';

/*
 * ⌘K and the screen that is open: what a screen offers (a tile's own keys at its top, the keys
 * of its bar, its menu; a project's menu, the Trash's key), ⌘K offers too, first in its list and
 * under the thing's name. The screen is read as a person sees it and compared with ⌘K's rows,
 * kind by kind, so a key or a row of the menu added without its row here fails. Then the actions
 * themselves, done from ⌘K. Nothing here empties the Trash: its dialog is opened and left again.
 */

failOnPageErrors();

const field = (dialog: Locator) => dialog.getByPlaceholder('Find a tile, a folder or an action');
/** The open screen's own rows in ⌘K: the group under its name. */
const here = (page: Page, heading: string) => find(page).getByRole('group', { name: heading });
const names = async (rows: Locator) => (await rows.allTextContents()).map((text) => text.trim());

/** Closes every menu that is open (a sub-menu's Escape may close only itself). */
async function closeMenus(page: Page) {
	for (let i = 0; i < 3 && (await page.getByRole('menu').count()) > 0; i++) {
		await page.keyboard.press('Escape');
	}
	await expect(page.getByRole('menu')).toHaveCount(0);
}

/** What a tile's screen keeps at its top, its own (never in the bar). */
const ABOVE: Record<string, string[]> = {
	slides: ['Present']
};

for (const kind of [
	'document',
	'sheet',
	'board',
	'slides',
	'dashboard',
	'page',
	'kanban'
] as const) {
	test(`⌘K offers what a ${kind}’s screen offers, no more and no less`, async ({ page }) => {
		const title = name(`Offer ${kind}`);
		await startTile(page, kind, title);
		const foot = page.locator('footer.bar');
		/** An action with ways, and what they are, as the screen shows them. */
		const ways: { name: string; holds: string[] }[] = [];

		// What is the kind's own stands at the top, never in the bar; ⌘K lists it first.
		const above = ABOVE[kind] ?? [];
		for (const label of above) {
			// An empty deck's „Present“ is off, and there all the same.
			const key = page.getByRole('button', { name: label, exact: true }).first();
			await expect(key).toBeVisible();
			await expect(foot.getByRole('button', { name: label, exact: true })).toHaveCount(0);
			if ((await key.getAttribute('aria-haspopup')) !== 'menu') continue;
			await key.click();
			const items = page.getByRole('menu').getByRole('menuitem');
			await expect(items.first()).toBeVisible();
			ways.push({ name: label, holds: await names(items) });
			await closeMenus(page);
		}

		// The bar's keys: the panel beside the tile's three, and nothing else (once the tile is read).
		await expect(foot.getByRole('button', { name: 'Info', exact: true })).toBeVisible();
		const keys = foot.getByRole('button');
		const bar: string[] = [];
		for (let i = 0; i < (await keys.count()); i++) {
			const key = keys.nth(i);
			bar.push((await key.getAttribute('aria-label')) ?? (await key.textContent())!.trim());
		}
		expect(bar).toEqual(['Comments', 'Version history', 'Info']);

		// The tile menu, from a right-click on the name; a row with ways shows them beside it.
		// („Move to“ lists the workspace's folders, whatever else made them; it is narrowed below.)
		const menu = await openTileMenu(page, title);
		const held = await names(menu.getByRole('menuitem'));
		expect(held).toEqual([
			'Rename',
			'Move to',
			'Pin to sidebar',
			'Copy link',
			'Copy prompt',
			'Duplicate',
			'Save as template',
			'Export',
			'Move to trash'
		]);
		const exporting = menu.getByRole('menuitem', { name: 'Export', exact: true });
		if ((await exporting.getAttribute('aria-haspopup')) === 'menu') {
			await exporting.click();
			const items = page.getByRole('menu').nth(1).getByRole('menuitem');
			await expect(items.first()).toBeVisible();
			ways.push({ name: 'Export', holds: await names(items) });
		}
		await closeMenus(page);

		const offered = [...above, ...bar, ...held];
		const dialog = await openFind(page);
		const rows = here(page, title).getByRole('option');
		await expect(rows.first()).toBeVisible();
		expect(await names(rows)).toEqual(offered);
		// It stands first in the list.
		await expect(dialog.getByRole('option').first()).toHaveText(offered[0]);

		// An action with ways: its row narrows the list to its ways, and to nothing else.
		for (const action of ways) {
			await here(page, title).getByRole('option', { name: action.name, exact: true }).click();
			await expect(field(dialog)).toHaveValue(`${action.name} `);
			await expect(field(dialog)).toBeFocused();
			await expect(dialog.getByRole('option')).toHaveCount(action.holds.length);
			expect(await names(rows)).toEqual(action.holds);
			// One Backspace goes back to the whole list; the hint row names it while narrowed.
			await expect(dialog.getByText(/Backspace\s+back/)).toBeVisible();
			await page.keyboard.press('Backspace');
			await expect(field(dialog)).toHaveValue('');
			await expect(rows).toHaveCount(offered.length);
			await expect(dialog.getByText(/Backspace\s+back/)).toHaveCount(0);
		}
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();

		await trashFromPage(page, title);
		await deleteForGood(page, title);
	});
}

test('from ⌘K: a sheet is downloaded as CSV, renamed, filed in a project, shows its Info and goes to the trash', async ({
	page
}) => {
	test.setTimeout(90_000);
	const project = name('Shelf');
	const title = name('Acted on');
	const renamed = name('Renamed');

	// Home shows no thing, so ⌘K has no such group there.
	await home(page);
	let dialog = await openFind(page);
	await expect(dialog.getByText('Recent', { exact: true })).toBeVisible();
	await expect(dialog.getByRole('option', { name: 'Rename', exact: true })).toHaveCount(0);
	await expect(dialog.getByRole('option', { name: 'Move to trash' })).toHaveCount(0);
	await page.keyboard.press('Escape');

	// A project to file into, and a sheet with something in it.
	await rail(page).getByRole('button', { name: 'New folder' }).click();
	await page.getByRole('dialog', { name: 'New folder' }).getByLabel('Name').fill(project);
	await page.getByRole('button', { name: 'Create folder' }).click();
	await page.waitForURL(/\/p\//);
	const projectUrl = page.url();
	await startTile(page, 'sheet', title);
	await content.sheet.write(page, 'Oats');
	const foot = page.locator('footer.bar');

	// One of Export's ways, found by its own word; Enter does the first row.
	dialog = await openFind(page);
	await field(dialog).fill('csv');
	await expect(dialog.getByRole('option').first()).toHaveText('Export: CSV, values only');
	const download = page.waitForEvent('download');
	await page.keyboard.press('Enter');
	expect((await download).suggestedFilename()).toMatch(/\.csv$/);
	await expect(dialog).toBeHidden();

	// Rename opens its dialog at once; afterwards the focus is on the new name in the bar.
	dialog = await openFind(page);
	await field(dialog).fill('rename');
	await expect(dialog.getByRole('option').first()).toHaveText('Rename');
	await page.keyboard.press('Enter');
	const naming = page.getByRole('dialog', { name: 'Rename' });
	await naming.getByLabel('Title').fill(renamed);
	await naming.getByRole('button', { name: 'Save' }).click();
	await expect(naming).toBeHidden();
	await expect(foot.getByText(renamed, { exact: true })).toBeFocused();

	// „Move to“ narrows to the projects; the one it is in is marked; typing picks among them.
	dialog = await openFind(page);
	const rows = here(page, renamed).getByRole('option');
	await here(page, renamed).getByRole('option', { name: 'Move to', exact: true }).click();
	await expect(field(dialog)).toHaveValue('Move to ');
	await expect(rows.filter({ hasText: 'No folder' })).toHaveAttribute('aria-checked', 'true');
	await expect(rows.filter({ hasText: project })).toHaveAttribute('aria-checked', 'false');
	await page.keyboard.type(`shelf ${run}`);
	await expect(dialog.getByRole('option')).toHaveCount(1);
	await page.keyboard.press('Enter');
	await expect(dialog).toBeHidden();
	await expect(foot.getByRole('navigation', { name: 'Path' })).toContainText(project);
	// Nothing of them matches: it says so, and offers nothing else.
	dialog = await openFind(page);
	await here(page, renamed).getByRole('option', { name: 'Move to', exact: true }).click();
	await expect(rows.filter({ hasText: project })).toHaveAttribute('aria-checked', 'true');
	await page.keyboard.type('no such shelf');
	await expect(dialog.getByText('Nothing under „Move to“ matches „no such shelf“.')).toBeVisible();
	await expect(dialog.getByRole('option')).toHaveCount(0);
	// The project's name alone finds the project, not a way to move the sheet.
	await field(dialog).fill(project);
	await expect(dialog.getByRole('option', { name: project, exact: true })).toBeVisible();
	await expect(dialog.getByRole('option', { name: /Move to/ })).toHaveCount(0);
	await page.keyboard.press('Escape');

	// Info opens beside the tile.
	dialog = await openFind(page);
	await field(dialog).fill('info');
	await expect(dialog.getByRole('option').first()).toHaveText('Info');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('complementary', { name: 'Info' })).toBeVisible();

	// „trash“: the open tile's own action stands before the place; it leaves for the project,
	// with Undo.
	dialog = await openFind(page);
	await field(dialog).fill('trash');
	await expect(dialog.getByRole('option').first()).toHaveText('Move to trash');
	await expect(dialog.getByRole('option', { name: 'Trash', exact: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await page.waitForURL(/\/p\//);
	await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
	await expect(page.locator('[data-slot="command-dialog-overlay"]')).toHaveCount(0);

	// A project's page: its menu's two actions.
	await openFind(page);
	await expect(here(page, project).getByRole('option').first()).toBeVisible();
	expect(await names(here(page, project).getByRole('option'))).toEqual([
		'Rename folder',
		'Remove folder'
	]);
	await page.keyboard.press('Escape');

	// The Trash, with the sheet in it: emptying asks first. The test leaves it at the question.
	await page.goto('/trash');
	await expect(trashRow(page, renamed)).toBeVisible();
	await openFind(page);
	await here(page, 'Trash').getByRole('option', { name: 'Empty trash' }).click();
	const asking = page.getByRole('dialog', { name: 'Empty the trash?' });
	await expect(asking).toBeVisible();
	await asking.getByRole('button', { name: 'Cancel' }).click();
	await expect(asking).toBeHidden();
	await expect(trashRow(page, renamed)).toBeVisible();
	await deleteForGood(page, renamed);

	// The project goes the same way it would from its menu.
	await page.goto(projectUrl);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(project);
	dialog = await openFind(page);
	await field(dialog).fill('remove');
	await expect(dialog.getByRole('option').first()).toHaveText('Remove folder');
	await page.keyboard.press('Enter');
	await page.getByRole('dialog').getByRole('button', { name: 'Remove folder' }).click();
	await page.waitForURL((url) => url.pathname === '/');
});

test('from ⌘K: the show starts with the keyboard in it', async ({ page }) => {
	test.setTimeout(60_000);
	// Slides: Present from ⌘K. The show has the focus, steps, and ends back on its key.
	const deck = name('Shown');
	await startTile(page, 'slides', deck);
	await content.slides.write(page, '# One');
	await page
		.getByRole('navigation', { name: 'Slides' })
		.getByRole('button', { name: 'Add slide' })
		.click();
	await writeSlide(page, ['# Two']);
	const dialog = await openFind(page);
	await field(dialog).fill('present');
	await expect(dialog.getByRole('option').first()).toHaveText('Present');
	await page.keyboard.press('Enter');
	const show = page.getByRole('dialog', { name: `${deck}, presenting` });
	await expect(show.getByRole('heading', { name: 'Two' })).toBeVisible();
	await expect(show).toBeFocused();
	await page.keyboard.press('ArrowLeft');
	await expect(show.getByRole('heading', { name: 'One' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(show).toBeHidden();
	await expect(page.getByRole('button', { name: 'Present' })).toBeFocused();
	await expect(page.locator('[role="dialog"]')).toHaveCount(0);
	await trashFromPage(page, deck);
	await deleteForGood(page, deck);
});

test('Enter right after typing a tile’s title starts nothing; once the tile is listed, Enter opens it', async ({
	page
}) => {
	// A title of its own per run of this test, so exactly one tile carries it.
	const title = name(`Looked for ${Math.random().toString(36).slice(2, 6)}`);
	await startTile(page, 'document', title);
	const made = page.url();
	await home(page);

	// The whole title at once and Enter with no wait: the search has not answered, the only
	// rows are the starts („New document „…““), and none of them may run.
	const dialog = await openFind(page);
	await field(dialog).fill(title);
	await page.keyboard.press('Enter');
	const tiles = dialog
		.locator('[data-slot="command-item"][data-value^="tile-"]')
		.filter({ hasText: title });
	await expect(tiles).toHaveCount(1);
	expect(new URL(page.url()).pathname).toBe('/');
	await expect(dialog).toBeVisible();
	// Nothing was started: the same title is still on offer as a new one, and there is one tile.
	await expect(dialog.getByRole('option', { name: `New document „${title}“` })).toBeVisible();
	await expect(dialog.getByRole('option').first()).toContainText(title);
	await expect(tiles).toHaveAttribute('aria-selected', 'true');

	// Listed, it is the first row: Enter opens it.
	await page.keyboard.press('Enter');
	await page.waitForURL(made);
	await expect(page.locator('[data-slot="command-dialog-overlay"]')).toHaveCount(0);

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
