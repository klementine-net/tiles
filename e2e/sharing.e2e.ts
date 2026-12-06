import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import {
	chooseFile,
	content,
	deleteForGood,
	failOnPageErrors,
	home,
	name,
	openFind,
	saved,
	startDocument,
	startTile,
	trashFromPage
} from './_lib';

/*
 * Sharing a tile by link, from both ends: the person in Tiles, and the friend who has nothing
 * but the link. It needs the sharing service running beside the app and the app pointed at it
 * (`pnpm share:start`, and SHARE_URL=http://localhost:5210 for the app's server or its Convex
 * deployment). Without it a development database offers no Share and these tests are skipped, but
 * `pnpm start` shares to the live service: they would put real copies there.
 */

failOnPageErrors();

const share = (page: Page) =>
	page.locator('footer.bar').getByRole('button', { name: 'Share', exact: true });
const shared = (page: Page) =>
	page.locator('footer.bar').getByRole('button', { name: 'Shared', exact: true });

const importKey = (page: Page) =>
	page.getByRole('region', { name: 'New' }).getByRole('button', { name: 'Import' });

/** Skips the test where this Tiles has no place to share to. */
async function offered(page: Page) {
	await expect(page.locator('footer.bar').getByRole('button', { name: 'Download' })).toBeEnabled();
	const there = await share(page)
		.waitFor({ timeout: 4_000 })
		.then(() => true)
		.catch(() => false);
	test.skip(!there, 'This Tiles has no sharing service set (SHARE_URL).');
}

const findings = async (page: Page) => {
	await page.evaluate(() =>
		Promise.allSettled(
			document
				.getAnimations()
				.filter((a) => a.effect?.getTiming().iterations !== Infinity)
				.map((a) => a.finished)
		)
	);
	return (
		await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
			.include('[role="dialog"]')
			.analyze()
	).violations.flatMap((v) => v.nodes.map((node) => `${v.id}: ${node.target.join(' ')}`));
};

/** Somebody else, in a browser of their own that has never seen this Tiles. */
async function friend(browser: Browser) {
	const context = await browser.newContext({ locale: 'en-US' });
	return context.newPage();
}

test('a document is shared, followed up and no longer shared', async ({
	page,
	context,
	browser
}) => {
	test.setTimeout(90_000);
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const title = name('Shared menu');
	await startDocument(page, title);
	await offered(page);
	await content.document.write(page, 'Six pies');
	await saved(page);

	await share(page).click();
	const dialog = page.getByRole('dialog', { name: `Share „${title}“` });
	await expect(dialog).toContainText('The comments stay here.');
	await expect(dialog).toContainText('deleted after 30 days');
	expect(await findings(page), 'before there is a link').toEqual([]);
	await dialog.getByRole('button', { name: 'Make a link' }).click();

	// The link is ready: the key that copies it has the focus, and the bar says it is shared.
	const copy = dialog.getByRole('button', { name: 'Copy link' });
	await expect(copy).toBeFocused();
	expect(await findings(page), 'with a link').toEqual([]);
	await copy.click();
	await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible();
	const url = await page.evaluate(() => navigator.clipboard.readText());
	expect(url).toBe(await dialog.getByLabel('Link to the copy').inputValue());
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(shared(page)).toBeFocused();

	const other = await friend(browser);
	await other.goto(url);
	await expect(other.getByRole('heading', { level: 1, name: title })).toBeVisible();
	await expect(other.getByText('Six pies')).toBeVisible();

	// What is written later stays here until it is sent.
	await content.document.write(page, 'Seven pies');
	await saved(page);
	await other.reload();
	await expect(other.getByText('Six pies')).toBeVisible();
	await shared(page).click();
	await expect(dialog).toContainText('The tile has changed since.');
	await dialog.getByRole('button', { name: 'Update the copy' }).click();
	await expect(dialog).not.toContainText('The tile has changed since.');
	expect(await dialog.getByLabel('Link to the copy').inputValue()).toBe(url);
	await other.reload();
	await expect(other.getByText('Seven pies')).toBeVisible();

	// Ending it asks once; then the link opens for nobody.
	await dialog.getByRole('button', { name: 'Stop sharing' }).click();
	const asked = page.getByRole('dialog', { name: `Stop sharing „${title}“?` });
	expect(await findings(page), 'asking before it ends').toEqual([]);
	await asked.getByRole('button', { name: 'Cancel' }).click();
	await expect(dialog.getByRole('button', { name: 'Copy link' })).toBeVisible();
	await dialog.getByRole('button', { name: 'Stop sharing' }).click();
	await asked.getByRole('button', { name: 'Stop sharing' }).click();
	await expect(asked).toBeHidden();
	await expect(page.getByText('No longer shared')).toBeVisible();
	await expect(share(page)).toBeVisible();
	expect((await other.goto(url))!.status()).toBe(404);

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a deck is shared from ⌘K, without its speaker notes', async ({ page, browser }) => {
	test.setTimeout(60_000);
	const title = name('Shared deck');
	await startTile(page, 'slides', title);
	await offered(page);
	await content.slides.write(page, '# Autumn at the counter');
	await page.getByLabel('Speaker notes').fill('Breathe first');
	await saved(page);

	const dialog = await openFind(page);
	await dialog.getByPlaceholder('Find a tile, a folder or an action').fill('share');
	await dialog.getByRole('option', { name: 'Share', exact: true }).click();
	const sharing = page.getByRole('dialog', { name: `Share „${title}“` });
	await expect(sharing).toContainText('Your speaker notes and the comments stay here.');
	await sharing.getByRole('button', { name: 'Make a link' }).click();
	const url = await sharing.getByLabel('Link to the copy').inputValue();
	await sharing.getByRole('button', { name: 'Close' }).click();

	const other = await friend(browser);
	await other.goto(url);
	await expect(
		other.getByRole('listitem', { name: 'Slide 1: Autumn at the counter' })
	).toBeVisible();
	const file = await (await other.request.get(`${url}/file`)).text();
	expect(file).toContain('Autumn at the counter');
	expect(file).not.toContain('Breathe');

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a dashboard is shared with the numbers of the sheet it reads, and the sheet is not', async ({
	page,
	browser
}) => {
	test.setTimeout(90_000);
	const sheetTitle = name('Sold');
	const title = name('Counter');
	await home(page);
	await chooseFile(page, () => importKey(page).click(), {
		name: `${sheetTitle}.csv`,
		text: 'Pie,Sold\nPear,4711\n'
	});
	await page.waitForURL(/\/a\/[a-z0-9]+$/);
	const sheet = page.url().split('/a/')[1];
	await offered(page);
	// A dashboard whose card reads that sheet, opened from its file.
	await home(page);
	await chooseFile(page, () => importKey(page).click(), {
		name: 'counter.dashboard.json',
		text: JSON.stringify({
			format: 'tiles-dashboard',
			title,
			version: 2,
			cards: [{ kind: 'table', title: 'Pies', width: 1, from: { sheet } }]
		})
	});
	await page.waitForURL(/\/a\/[a-z0-9]+$/);
	await expect(page.getByRole('article', { name: 'Pies' })).toContainText('4,711');

	await share(page).click();
	const dialog = page.getByRole('dialog', { name: `Share „${title}“` });
	await expect(dialog).toContainText('not the sheets or databases they come from');
	await dialog.getByRole('button', { name: 'Make a link' }).click();
	const url = await dialog.getByLabel('Link to the copy').inputValue();
	await dialog.getByRole('button', { name: 'Close' }).click();
	const other = await friend(browser);
	await other.goto(url);
	await expect(other.getByRole('article', { name: 'Pies' })).toContainText('4,711');
	const file = await (await other.request.get(`${url}/file`)).text();
	expect(file).not.toContain(sheet);
	expect(file).not.toContain(sheetTitle);

	await trashFromPage(page, title);
	await deleteForGood(page, title);
	await page.goto(`/a/${sheet}`);
	await trashFromPage(page, sheetTitle);
	await deleteForGood(page, sheetTitle);
});

test('a page is shared with what was entered in it, and warns before it starts', async ({
	page,
	browser
}) => {
	test.setTimeout(60_000);
	const title = name('Shared page');
	await startTile(page, 'page', title);
	await offered(page);
	await page.getByRole('button', { name: 'Start from an example' }).click();
	const mine = page.frameLocator('iframe');
	await mine.getByRole('textbox').fill('Order pears');
	await mine.getByRole('button', { name: 'Add' }).click();
	await expect(mine.getByText('Order pears')).toBeVisible();
	await saved(page);
	await share(page).click();
	const dialog = page.getByRole('dialog', { name: `Share „${title}“` });
	await expect(dialog).toContainText('What people have entered in the page goes along');
	await dialog.getByRole('button', { name: 'Make a link' }).click();
	const url = await dialog.getByLabel('Link to the copy').inputValue();
	await dialog.getByRole('button', { name: 'Close' }).click();

	const other = await friend(browser);
	await other.goto(url);
	const notice = other.getByRole('dialog', {
		name: 'Someone made this page, perhaps with AI'
	});
	await expect(notice).toContainText('Nobody has checked it.');
	await expect(other.locator('iframe')).toHaveCount(0);
	await notice.getByRole('button', { name: 'I understand' }).click();
	const theirs = other.frameLocator('main iframe');
	await expect(theirs.getByText('Order pears')).toBeVisible();
	// What the friend enters stays with them: not in the copy, and not in the tile.
	await theirs.getByRole('textbox').fill('Feed the cat');
	await theirs.getByRole('button', { name: 'Add' }).click();
	await expect(theirs.getByText('Feed the cat')).toBeVisible();
	await expect(theirs.getByText('Guest')).toBeVisible();
	await page.waitForTimeout(1000);
	await expect(mine.getByText('Feed the cat')).toHaveCount(0);
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a picture goes along in the copy, for someone who cannot reach this Tiles', async ({
	page,
	browser
}) => {
	const title = name('Shared picture');
	await startDocument(page, title);
	await offered(page);
	await content.document.write(page, 'The counter');
	const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 30"><rect width="40" height="30" fill="teal"/></svg>`;
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Add picture' }).click();
	await (
		await chooser
	).setFiles({ name: 'a.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(drawing) });
	await expect(page.locator('figure.picture:not([data-waiting]) img')).toHaveCount(1);
	await saved(page);
	await share(page).click();
	const dialog = page.getByRole('dialog', { name: `Share „${title}“` });
	await dialog.getByRole('button', { name: 'Make a link' }).click();
	const url = await dialog.getByLabel('Link to the copy').inputValue();
	await dialog.getByRole('button', { name: 'Close' }).click();
	const other = await friend(browser);
	const asked: string[] = [];
	other.on('request', (r) => asked.push(new URL(r.url()).host));
	await other.goto(url);
	const picture = other.locator('figure.picture img');
	await expect(picture).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
	expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
	expect([...new Set(asked.filter(Boolean))]).toEqual([new URL(url).host]);
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('on a phone the words stand above the keys, never beside them', async ({ page }) => {
	const title = name('Shared on a phone');
	await startDocument(page, title);
	await offered(page);
	await page.setViewportSize({ width: 375, height: 720 });
	await share(page).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	const stacked = async () => {
		const rows = await dialog.evaluate((root) => {
			const boxes = (selector: string) =>
				[...root.querySelectorAll<HTMLElement>(selector)]
					.filter((el) => el.checkVisibility() && !el.closest('.sr-only'))
					.map((el) => ({ name: el.textContent!.trim(), box: el.getBoundingClientRect() }));
			const keys = boxes('button').filter((key) => key.name);
			return boxes('h2, p, input').flatMap((words) =>
				keys
					.filter((key) => key.box.top < words.box.bottom && key.box.bottom > words.box.top)
					.map((key) => `${words.name} | ${key.name}`)
			);
		});
		expect(rows).toEqual([]);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
	};
	await stacked();
	await dialog.getByRole('button', { name: 'Make a link' }).click();
	await expect(dialog.getByRole('button', { name: 'Copy link' })).toBeVisible();
	await stacked();
	expect(await findings(page)).toEqual([]);
	await dialog.getByRole('button', { name: 'Stop sharing' }).click();
	await stacked();
	await page.getByRole('button', { name: 'Stop sharing' }).click();
	await expect(page.getByText('No longer shared')).toBeVisible();
	await page.setViewportSize({ width: 1280, height: 820 });
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
