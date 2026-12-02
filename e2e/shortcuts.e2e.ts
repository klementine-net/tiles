import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	deleteForGood,
	failOnPageErrors,
	find,
	home,
	name,
	openFind,
	startDocument,
	startTile,
	trashFromPage
} from './_lib.ts';

/*
 * The app's keyboard shortcuts (TanStack Hotkeys, under src/lib/shell/shortcuts.svelte.ts) as a
 * person meets them: what the `?` sheet lists and with which keys, and where a plain key stays
 * with what has the focus (a field, a tile's own screen) while a Ctrl key still reaches through.
 */

failOnPageErrors();

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Keyboard shortcuts' });

/** The key caps the sheet shows beside this label. */
const capsOf = (list: Locator, label: string) =>
	list
		.getByRole('term')
		.filter({ hasText: new RegExp(`^${label}$`) })
		.locator('xpath=following-sibling::dd[1]');

test('the ? sheet lists the shortcuts under their headings, with their keys', async ({ page }) => {
	await home(page);
	await page.keyboard.press('?');
	const list = sheet(page);
	await expect(list).toBeVisible();
	await expect(list.getByRole('heading', { name: 'Navigation' })).toBeVisible();
	await expect(list.getByRole('heading', { name: 'General' })).toBeVisible();
	await expect(capsOf(list, 'Find a tile or run an action').locator('kbd')).toHaveText([
		'Ctrl',
		'K'
	]);
	await expect(capsOf(list, 'Go to Home')).toHaveText(/G\s*then\s*H/);
	await expect(capsOf(list, 'Show keyboard shortcuts').locator('kbd')).toHaveText(['?']);
	await page.keyboard.press('Escape');
	await expect(list).toBeHidden();

	// A document adds its own; the one that only lets go of a thread is not listed.
	const title = name('Shortcuts document');
	await startDocument(page, title);
	const dialog = await openFind(page);
	await dialog.getByRole('option', { name: 'Keyboard shortcuts' }).click();
	await expect(capsOf(sheet(page), 'Add a note to the selected words').locator('kbd')).toHaveText([
		'Ctrl',
		'Alt',
		'M'
	]);
	await expect(sheet(page).getByText('Let go of the thread')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(sheet(page)).toBeHidden();
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a plain key typed into a field stays in it; Ctrl+K reaches through', async ({ page }) => {
	await home(page);
	const dialog = await openFind(page);
	const field = dialog.getByPlaceholder('Find a tile, a project or an action');
	await expect(field).toBeFocused();
	for (const key of ['g', 't', '?']) await page.keyboard.press(key);
	await expect(field).toHaveValue('gt?');
	await expect(sheet(page)).toBeHidden();
	await expect(page).not.toHaveURL(/\/trash$/);
	// ⌘K's own key closes it from its field.
	await page.keyboard.press('Control+k');
	await expect(find(page)).toBeHidden();
});

test('in a tile’s own screen the plain keys are the screen’s; Ctrl+K reaches through', async ({
	page
}) => {
	const title = name('Shortcuts board');
	await startTile(page, 'board', title);
	await page.getByRole('application', { name: 'Canvas' }).click();
	// The focus is in the tile's own screen, which takes the plain keys.
	await expect
		.poll(() => page.evaluate(() => !!document.activeElement?.closest('[data-editor-owner]')))
		.toBe(true);
	for (const key of ['g', 't', '?']) await page.keyboard.press(key);
	await expect(sheet(page)).toBeHidden();
	await expect(page).toHaveURL(/\/a\/[a-z0-9]+$/);
	await page.keyboard.press('Control+k');
	await expect(find(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(find(page)).toBeHidden();
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
