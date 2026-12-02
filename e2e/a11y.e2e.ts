import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { startFakeMcp } from '../tests/fake-mcp.ts';
import { deleteForGood, startTile, trashFromPage } from './_lib.ts';

/*
 * The frame for people who do not use a pointer or do not see the screen, as far as a machine
 * can tell: every screen of the frame passes axe (WCAG 2.2 A and AA) in light and in dark, and
 * a keyboard gets past the rail in one step. This is not a screen-reader test: nobody listened.
 * The test makes one document and deletes it for good at the end.
 */

const run = Math.random().toString(36).slice(2, 7);

/**
 * Known and left out: the shared Command part (klementine.ui) keeps its scroll area inside the
 * listbox, so the listbox has a child that is no option, and the scroll area has nothing to
 * focus (the focus stays in the field, as in any combobox). To fix in klementine.ui.
 */
const KNOWN = new Set(['aria-required-children', 'scrollable-region-focusable']);

/**
 * What axe finds on the page once it has come to rest, one line per element. A layer that is
 * still fading in has less contrast than it ends with, so the transitions finish first.
 */
async function findings(page: Page): Promise<string[]> {
	await page
		.waitForFunction(
			() =>
				document
					.getAnimations()
					.every(
						(animation) =>
							animation.playState !== 'running' ||
							animation.effect?.getComputedTiming().endTime === Infinity
					),
			undefined,
			{ timeout: 3000 }
		)
		.catch(() => undefined);
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
		.analyze();
	return violations.flatMap((violation) =>
		violation.nodes
			.filter((node) => !(KNOWN.has(violation.id) && node.html.includes('data-slot="command-list')))
			.map((node) => `${violation.id}: ${node.target.join(' ')}`)
	);
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Tiles' });

async function home(page: Page) {
	await page.goto('/');
	await expect(rail(page).getByText('Projects', { exact: true })).toBeVisible();
}

for (const theme of ['light', 'dark'] as const) {
	test(`the frame's screens pass axe in ${theme}`, async ({ page }) => {
		test.setTimeout(90_000);
		await page.emulateMedia({ colorScheme: theme });
		await page.addInitScript((t) => localStorage.setItem('tiles.theme', t), theme);
		const title = `E2E Axe ${theme} ${run}`;

		await home(page);
		expect(await findings(page), 'Home').toEqual([]);

		// ⌘K, empty and typed into; it starts the document the other screens use.
		await page.keyboard.press('Control+k');
		const find = page.getByRole('dialog', { name: 'Find' });
		await expect(find.getByRole('option').first()).toBeVisible();
		expect(await findings(page), '⌘K').toEqual([]);
		await find.getByPlaceholder('Find a tile, a project or an action').fill(title);
		await expect(find.getByRole('option', { name: `New document „${title}“` })).toBeVisible();
		expect(await findings(page), '⌘K typed into').toEqual([]);
		await find.getByRole('option', { name: `New document „${title}“` }).click();
		await page.waitForURL(/\/a\/[a-z0-9]+$/);
		await expect(page.locator('[data-slot="command-dialog-overlay"]')).toHaveCount(0);

		// A tile's page: bare, with Info, with its menu open, with the History.
		await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
		// Loaded: until then its Download key is off, and a key that is off is paler on purpose.
		await expect(page.getByRole('button', { name: 'Download' })).toBeEnabled();
		expect(await findings(page), 'a document').toEqual([]);
		// ⌘K on a tile: the tile's own actions stand first; then narrowed to one action's ways.
		await page.keyboard.press('Control+k');
		await expect(find.getByRole('option', { name: 'Move to trash' })).toBeVisible();
		expect(await findings(page), '⌘K on a tile').toEqual([]);
		await find.getByRole('option', { name: 'Move to', exact: true }).click();
		await expect(find.getByRole('option', { name: 'No project' })).toBeVisible();
		expect(await findings(page), '⌘K, the ways of an action').toEqual([]);
		await page.keyboard.press('Escape');
		await expect(find).toBeHidden();
		await page.getByRole('button', { name: 'Info', exact: true }).click();
		await expect(page.getByRole('complementary', { name: 'Info' })).toBeVisible();
		expect(await findings(page), 'Info').toEqual([]);
		await page.getByRole('button', { name: `Actions for ${title}` }).click();
		await expect(page.getByRole('menuitem', { name: 'Version history' })).toBeVisible();
		expect(await findings(page), 'the tile menu').toEqual([]);
		await page.getByRole('menuitem', { name: 'Version history' }).click();
		await expect(page.getByRole('complementary', { name: 'Version history' })).toBeVisible();
		expect(await findings(page), 'History').toEqual([]);

		// Settings, section by section.
		await page.keyboard.press('g');
		await page.keyboard.press('s');
		const settings = page.getByRole('dialog', { name: 'Settings' });
		await expect(settings).toBeVisible();
		for (const section of ['General', 'Keyboard shortcuts', 'Members', 'Agents', 'Connections']) {
			await settings.getByRole('button', { name: section, exact: true }).click();
			expect(await findings(page), `Settings, ${section}`).toEqual([]);
		}
		await page.keyboard.press('Escape');
		await expect(settings).toBeHidden();

		// The Trash, with the document in it; then it goes for good.
		await page.getByRole('button', { name: `Actions for ${title}` }).click();
		await page.getByRole('menuitem', { name: 'Move to trash' }).click();
		await page.waitForURL((url) => !url.pathname.startsWith('/a/'));
		await page.goto('/trash');
		const row = page.locator('[data-slot="item"]').filter({ hasText: title });
		await expect(row).toBeVisible();
		expect(await findings(page), 'Trash').toEqual([]);
		await row.getByRole('button', { name: 'Delete for good' }).click();
		const confirm = page.getByRole('dialog', { name: `Delete „${title}“ for good?` });
		await expect(confirm).toBeVisible();
		expect(await findings(page), 'the delete dialog').toEqual([]);
		await confirm.getByRole('button', { name: 'Delete for good' }).click();
		await expect(row).toHaveCount(0);
	});
}

for (const theme of ['light', 'dark'] as const) {
	test(`a dashboard's screens pass axe in ${theme}`, async ({ page }) => {
		test.setTimeout(120_000);
		await page.emulateMedia({ colorScheme: theme });
		await page.addInitScript((t) => localStorage.setItem('tiles.theme', t), theme);
		// A made-up database MCP server on this machine, for the cards' queries.
		const db = await startFakeMcp();
		const dbName = `E2E Axe DB ${theme} ${run}`;
		const settingsOn = async () => {
			await page.keyboard.press('g');
			await page.keyboard.press('s');
			const settings = page.getByRole('dialog', { name: 'Settings' });
			await settings.getByRole('button', { name: 'Connections', exact: true }).click();
			return settings;
		};
		try {
			const title = `E2E Axe dashboard ${theme} ${run}`;
			await startTile(page, 'dashboard', title);
			await expect(page.getByText('Nothing on this dashboard yet')).toBeVisible();
			expect(await findings(page), 'an empty dashboard').toEqual([]);

			// The workspace's connection, added in Settings.
			const settings = await settingsOn();
			await settings.getByRole('textbox', { name: 'Name' }).fill(dbName);
			await settings.getByLabel('Address').fill(db.url);
			await settings.getByLabel('Token').fill('secret-token');
			await settings.getByRole('button', { name: 'Add connection' }).click();
			await expect(
				settings.locator('[data-slot="item"]').filter({ hasText: dbName })
			).toBeVisible();
			expect(await findings(page), 'Settings, a connection').toEqual([]);
			await page.keyboard.press('Escape');
			await expect(settings).toBeHidden();

			// The card dialog, a sheet and a query; it adds the chart the other screens use.
			const addKey = page.locator('button[aria-haspopup="menu"]', { hasText: 'Add card' });
			await addKey.last().click();
			await expect(page.getByRole('menuitem', { name: 'Bar chart' })).toBeVisible();
			expect(await findings(page), 'the menu of card kinds').toEqual([]);
			await page.getByRole('menuitem', { name: 'Bar chart' }).click();
			const dialog = page.getByRole('dialog', { name: 'Add a card' });
			await dialog.getByLabel('Title').fill('Visits and sign-ups');
			expect(await findings(page), 'the card dialog, a sheet').toEqual([]);
			await dialog.getByRole('radio', { name: 'Summed up' }).click();
			expect(await findings(page), 'the card dialog, a sheet summed up').toEqual([]);
			await dialog.getByRole('radio', { name: 'From a query' }).click();
			await dialog.getByRole('combobox', { name: 'Connection' }).click();
			await page.getByRole('option', { name: dbName }).click();
			await dialog.getByLabel('SQL').fill('select month, visits, signups from traffic');
			expect(await findings(page), 'the card dialog, a query').toEqual([]);
			await dialog.getByRole('button', { name: 'Add card' }).click();
			await expect(dialog).toBeHidden();

			// A number beside it, then the chart as it is, as a table, and with its menu open.
			await addKey.click();
			await page.getByRole('menuitem', { name: 'Number' }).click();
			await dialog.getByLabel('Title').fill('Visits in all');
			await dialog.getByRole('radio', { name: 'From a query' }).click();
			await dialog.getByRole('combobox', { name: 'Connection' }).click();
			await page.getByRole('option', { name: dbName }).click();
			await dialog.getByLabel('SQL').fill('select sum(visits) as total from traffic');
			await dialog.getByRole('button', { name: 'Add card' }).click();
			await expect(dialog).toBeHidden();
			const chart = page.getByRole('article', { name: 'Visits and sign-ups' });
			await expect(chart.getByRole('img')).toBeVisible();
			await expect(page.getByRole('article', { name: 'Visits in all' })).toContainText('4,450');
			expect(await findings(page), 'a dashboard with cards').toEqual([]);
			const menuKey = chart.getByRole('button', {
				name: 'Actions for the card Visits and sign-ups'
			});
			await menuKey.click();
			await expect(page.getByRole('menuitem', { name: 'Show as table' })).toBeVisible();
			expect(await findings(page), 'a card’s menu').toEqual([]);
			await page.getByRole('menuitem', { name: 'Show as table' }).click();
			await expect(chart.getByRole('table')).toBeVisible();
			expect(await findings(page), 'a card as a table').toEqual([]);

			// A card whose query the database refuses, in its own words.
			const number = page.getByRole('article', { name: 'Visits in all' });
			await number.getByRole('button', { name: 'Actions for the card Visits in all' }).click();
			await page.getByRole('menuitem', { name: 'Edit' }).click();
			const editing = page.getByRole('dialog', { name: 'Edit card' });
			await editing.getByLabel('SQL').fill('select * from nowhere');
			await editing.getByRole('button', { name: 'Save' }).click();
			await expect(number.getByRole('alert')).toContainText('does not exist');
			expect(await findings(page), 'a card whose query failed').toEqual([]);

			await trashFromPage(page, title);
			await deleteForGood(page, title);
		} finally {
			const settings = await settingsOn();
			const row = settings.locator('[data-slot="item"]').filter({ hasText: dbName });
			if (await row.count()) {
				await row.getByRole('button', { name: 'Remove' }).click();
				await page
					.getByRole('dialog', { name: `Remove „${dbName}“?` })
					.getByRole('button', { name: 'Remove' })
					.click();
				await expect(row).toHaveCount(0);
			}
			await db.close();
		}
	});
}

for (const theme of ['light', 'dark'] as const) {
	test(`a page's screens pass axe in ${theme}`, async ({ page }) => {
		test.setTimeout(90_000);
		await page.emulateMedia({ colorScheme: theme });
		await page.addInitScript((t) => localStorage.setItem('tiles.theme', t), theme);
		const title = `E2E Axe page ${theme} ${run}`;
		await startTile(page, 'page', title);
		await expect(page.getByText('This page has no screen yet')).toBeVisible();
		expect(await findings(page), 'an empty page').toEqual([]);

		// The example in its frame, with something on its list: the stylesheet a page starts
		// with is checked along with it.
		await page.getByRole('button', { name: 'Start from an example' }).click();
		const app = page.frameLocator('iframe');
		await app.getByPlaceholder('Add something').fill('Oat milk');
		await app.getByRole('button', { name: 'Add', exact: true }).click();
		await expect(app.getByRole('listitem')).toContainText('Oat milk');
		await app.getByRole('checkbox', { name: 'Oat milk' }).check();
		expect(await findings(page), 'a page with its example').toEqual([]);

		await page.getByRole('button', { name: 'Edit HTML' }).click();
		await expect(page.getByLabel('The page’s HTML')).toBeVisible();
		expect(await findings(page), 'the HTML editor').toEqual([]);
		await page.getByRole('button', { name: 'Cancel' }).click();

		await trashFromPage(page, title);
		await deleteForGood(page, title);
	});
}

for (const theme of ['light', 'dark'] as const) {
	test(`the slides' screens pass axe in ${theme}`, async ({ page }) => {
		test.setTimeout(90_000);
		await page.emulateMedia({ colorScheme: theme });
		await page.addInitScript((t) => localStorage.setItem('tiles.theme', t), theme);
		const title = `E2E Axe slides ${theme} ${run}`;
		await startTile(page, 'slides', title);
		await expect(page.getByText('No slides yet')).toBeVisible();
		expect(await findings(page), 'an empty deck').toEqual([]);

		// A slide with points and a chart: the strip, the stage and what is under it.
		await page.getByRole('button', { name: 'Add slide' }).click();
		await page
			.getByLabel('Text', { exact: true })
			.fill('# Why now\n\n- Visits doubled\n- **Sign-ups** follow');
		await page.getByRole('button', { name: 'Add a chart or table' }).click();
		const dialog = page.getByRole('dialog', { name: 'Add a chart or table' });
		await dialog.getByRole('radio', { name: 'Typed here' }).click();
		expect(await findings(page), 'the chart dialog').toEqual([]);
		await dialog.getByRole('button', { name: 'Add a chart or table' }).click();
		await expect(dialog).toBeHidden();
		await expect(page.locator('.stage').getByRole('img', { name: 'Why now' })).toBeVisible();
		expect(await findings(page), 'a deck with a slide').toEqual([]);

		await page.getByRole('button', { name: 'Present' }).click();
		const show = page.getByRole('dialog', { name: `${title}, presenting` });
		await expect(show.getByRole('heading', { name: 'Why now' })).toBeVisible();
		expect(await findings(page), 'the show').toEqual([]);
		await page.keyboard.press('Escape');
		await expect(show).toBeHidden();

		await trashFromPage(page, title);
		await deleteForGood(page, title);
	});
}

for (const theme of ['light', 'dark'] as const) {
	test(`a board's and a project's screens pass axe in ${theme}`, async ({ page }) => {
		test.setTimeout(90_000);
		await page.emulateMedia({ colorScheme: theme });
		await page.addInitScript((t) => localStorage.setItem('tiles.theme', t), theme);

		// A board: its row of tools above the canvas, the look's panel and a group's menu open.
		const title = `E2E Axe board ${theme} ${run}`;
		await startTile(page, 'board', title);
		const tools = page.getByRole('toolbar', { name: 'Tools' });
		await expect(tools).toBeVisible();
		await expect(page.getByRole('button', { name: 'Download' })).toBeEnabled();
		expect(await findings(page), 'an empty board').toEqual([]);
		await tools.getByRole('button', { name: 'Style' }).click();
		await expect(page.getByRole('group', { name: 'Style' })).toBeVisible();
		expect(await findings(page), 'the Style panel').toEqual([]);
		await page.keyboard.press('Escape');
		await tools.getByRole('button', { name: 'More shapes' }).click();
		await expect(page.getByRole('menuitemradio', { name: 'Ellipse' })).toBeVisible();
		expect(await findings(page), 'a group of tools').toEqual([]);
		await page.keyboard.press('Escape');
		await trashFromPage(page, title);
		await deleteForGood(page, title);

		// A project's page: its name at the top, the bar at the foot, its menu open.
		const project = `E2E Axe project ${theme} ${run}`;
		await home(page);
		await rail(page).getByRole('button', { name: 'New project' }).click();
		await page.getByRole('dialog', { name: 'New project' }).getByLabel('Name').fill(project);
		await page.getByRole('button', { name: 'Create project' }).click();
		await page.waitForURL(/\/p\//);
		await expect(page.getByRole('heading', { level: 1, name: project })).toBeVisible();
		expect(await findings(page), 'a project').toEqual([]);
		await page.getByRole('button', { name: 'Actions for this project' }).click();
		await expect(page.getByRole('menuitem', { name: 'Remove project' })).toBeVisible();
		expect(await findings(page), 'the project menu').toEqual([]);
		await page.getByRole('menuitem', { name: 'Remove project' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Remove project' }).click();
		await page.waitForURL((url) => url.pathname === '/');
	});
}

test('a keyboard gets past the rail in one step', async ({ page }) => {
	await home(page);
	await page.keyboard.press('Tab');
	const skip = page.getByRole('button', { name: 'Skip to content' });
	await expect(skip).toBeFocused();
	await expect(skip).toBeInViewport();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('main')).toBeFocused();
	// The next Tab is the screen's first key, not the rail's.
	await page.keyboard.press('Tab');
	await expect(page.getByRole('main').getByRole('button', { name: 'Import' })).toBeFocused();
});
