import { expect, test } from '@playwright/test';
import {
	deleteForGood,
	failOnPageErrors,
	home,
	name,
	rail,
	saved,
	startTile,
	trashFromPage
} from './_lib';

/*
 * A screen's shape beyond the document (format.e2e.ts): a board's tools are a flat row above
 * its canvas, with nothing floating over it; a project and the Trash begin with their name
 * and have the slim bar at the foot, like every tile; Home's greeting holds its room; a
 * tile's row in the rail gives its name the whole row.
 */

failOnPageErrors();

test('a board’s tools stand in a flat row above the canvas, and their keys still reach it', async ({
	page
}) => {
	const title = name('Flat board');
	await startTile(page, 'board', title);
	const tools = page.getByRole('toolbar', { name: 'Tools' });
	const zoom = page.getByRole('toolbar', { name: 'Zoom' });
	const canvas = page.getByRole('application', { name: 'Canvas' });
	await expect(tools).toBeVisible();

	// Nothing floats: the row ends where the canvas begins, and its bars cast no shadow.
	const row = (await tools.boundingBox())!;
	const area = (await canvas.boundingBox())!;
	expect(row.y + row.height).toBeLessThanOrEqual(area.y);
	expect((await zoom.boundingBox())!.y).toBe(row.y);
	await expect(page.getByRole('toolbar')).toHaveCount(2);
	for (const bar of [tools, zoom])
		expect(await bar.evaluate((el) => getComputedStyle(el).boxShadow)).not.toMatch(/[1-9]\d*px/);

	// A rectangle, dragged out with its tool.
	await tools.getByRole('radio', { name: 'Rectangle' }).click();
	const cx = area.x + area.width / 2;
	const cy = area.y + area.height / 2;
	await page.mouse.move(cx - 120, cy - 60);
	await page.mouse.down();
	await page.mouse.move(cx + 120, cy + 60, { steps: 8 });
	await page.mouse.up();
	const shapes = page.locator('.kd-shape');
	await expect(shapes).toHaveCount(1);

	// The row is the canvas's own: with one of its keys focused, a tool's letter and the
	// keyboard's Undo still go to the canvas.
	const select = tools.getByRole('radio', { name: 'Select' });
	await select.click();
	await expect(select).toBeFocused();
	await page.keyboard.press('r');
	await expect(tools.getByRole('radio', { name: 'Rectangle' })).toBeChecked();
	await page.keyboard.press('v');
	await expect(select).toBeChecked();
	await page.keyboard.press('Control+z');
	await expect(shapes).toHaveCount(0);
	await tools.getByRole('button', { name: 'Redo' }).click();
	await expect(shapes).toHaveCount(1);

	// A group's other tools open under its key, not over the row.
	const more = tools.getByRole('button', { name: 'More shapes' });
	await more.click();
	const menu = page.getByRole('menu');
	await expect(menu).toBeVisible();
	expect((await menu.boundingBox())!.y).toBeGreaterThan((await more.boundingBox())!.y);
	await page.getByRole('menuitemradio', { name: 'Ellipse' }).click();
	await expect(tools.getByRole('radio', { name: 'Ellipse' })).toBeChecked();

	// The look, behind one key of the row: its panel hangs under the row, in the engine's
	// colours, and sets what is selected.
	await select.click();
	await page.keyboard.press('Control+a');
	const style = tools.getByRole('button', { name: 'Style' });
	await style.click();
	const panel = page.getByRole('group', { name: 'Style' });
	await expect(panel).toBeVisible();
	expect((await panel.boundingBox())!.y).toBeGreaterThanOrEqual(row.y + row.height);
	const red = panel.getByRole('radio', { name: 'Red', exact: true });
	expect(
		await red.locator('[data-slot="swatch"]').evaluate((el) => getComputedStyle(el).backgroundColor)
	).not.toBe('rgba(0, 0, 0, 0)');
	await red.click();
	await expect(shapes.first()).toHaveAttribute('data-color', 'red');
	await expect(style.locator('[data-slot="swatch"]')).toHaveAttribute('data-color', 'red');
	await page.keyboard.press('Escape');
	await expect(panel).toBeHidden();
	await expect(shapes).toHaveCount(1);

	// The zoom, at the row's end.
	const percent = zoom.getByRole('button', { name: /Back to 100%$/ });
	const before = await percent.innerText();
	await zoom.getByRole('button', { name: 'Zoom in' }).click();
	await expect(percent).not.toHaveText(before);

	// With the rail hidden, the key that shows it stands in the row's line, before the tools.
	await page.keyboard.press('Control+\\');
	const show = page.getByRole('button', { name: 'Show sidebar' });
	const key = (await show.boundingBox())!;
	const first = (await select.boundingBox())!;
	expect(key.x + key.width).toBeLessThanOrEqual(first.x);
	expect(Math.abs(key.y + key.height / 2 - (first.y + first.height / 2))).toBeLessThanOrEqual(1);
	await show.click();
	await expect(page.getByRole('navigation', { name: 'Tiles' })).toBeVisible();

	// The tile's name and the keys of the panel beside it stand under it.
	const foot = page.locator('footer.bar');
	await expect(foot.getByRole('button', { name: 'Info', exact: true })).toBeVisible();
	// Asked until the layout has come to rest: read in the instant the rail comes back, the
	// footer was once measured a few pixels off, in no frame that is painted.
	await expect
		.poll(async () => (await foot.boundingBox())!.y + 1)
		.toBeGreaterThanOrEqual(area.y + area.height);

	await saved(page);
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a project and the Trash begin with their name; where they sit and what is done with them is at the foot', async ({
	page
}) => {
	const project = name('Shaped');
	await home(page);
	await rail(page).getByRole('button', { name: 'New folder' }).click();
	await page.getByRole('dialog', { name: 'New folder' }).getByLabel('Name').fill(project);
	await page.getByRole('button', { name: 'Create folder' }).click();
	await page.waitForURL(/\/p\//);

	// The project: its name is the one heading, at the top; nothing stands above it.
	const heading = page.getByRole('heading', { level: 1 });
	await expect(heading).toHaveText(project);
	await expect(heading).toHaveCount(1);
	await expect(page.locator('header.bar')).toHaveCount(0);
	const foot = page.locator('footer.bar');
	const height = page.viewportSize()!.height;
	expect((await heading.boundingBox())!.y).toBeLessThan(height / 3);
	let bar = (await foot.boundingBox())!;
	expect(bar.y + bar.height).toBe(height);
	await expect(foot.getByRole('navigation', { name: 'Path' })).toContainText(project);

	// Its menu is in that bar, and opens upwards from it.
	await foot.getByRole('button', { name: 'Actions for this folder' }).click();
	const remove = page.getByRole('menuitem', { name: 'Remove folder' });
	expect((await remove.boundingBox())!.y).toBeLessThan(bar.y);
	await remove.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Remove folder' }).click();
	await page.waitForURL((url) => url.pathname === '/');

	// The Trash: the same shape.
	await page.goto('/trash');
	await expect(heading).toHaveText('Trash');
	await expect(heading).toHaveCount(1);
	await expect(page.locator('header.bar')).toHaveCount(0);
	expect((await heading.boundingBox())!.y).toBeLessThan(height / 3);
	bar = (await foot.boundingBox())!;
	expect(bar.y + bar.height).toBe(height);
	await expect(foot.getByRole('navigation', { name: 'Path' })).toContainText('Trash');
});

test('Home’s greeting keeps its room: whatever the line, the language and the width, nothing under it moves', async ({
	page,
	context,
	browser,
	baseURL
}) => {
	// Every line there is: the four parts of the day on three days in a row.
	const moments = [8, 14, 20, 23].flatMap((hour) =>
		[27, 28, 29].map((day) => new Date(2026, 10, day, hour, 30))
	);
	// What the heading and its room measure: the room is the heading's own block.
	const room = (on: typeof page) =>
		on.locator('h1').evaluate((h1) => Math.round(h1.parentElement!.getBoundingClientRect().height));

	for (const locale of ['en', 'de']) {
		await context.addCookies([{ name: 'PARAGLIDE_LOCALE', value: locale, url: baseURL! }]);
		// A desk, the narrowest window with the face beside the line, a phone, a small phone.
		for (const width of [1280, 561, 390, 320]) {
			const viewport = { width, height: 820 };
			// Before the page runs: the room as the server sent it, with no line in it yet.
			const still = await browser.newContext({ baseURL, viewport, javaScriptEnabled: false });
			await still.addCookies([{ name: 'PARAGLIDE_LOCALE', value: locale, url: baseURL! }]);
			const before = await still.newPage();
			await before.goto('/');
			const held = await room(before);
			await still.close();

			await page.setViewportSize(viewport);
			await page.clock.setFixedTime(moments[0]);
			await page.goto('/');
			const heading = page.getByRole('heading', { level: 1 });
			const lines = new Set<string>();
			for (const moment of moments) {
				// Home greets the hour again when it is looked at again.
				await page.clock.setFixedTime(moment);
				await page.evaluate(() => window.dispatchEvent(new Event('focus')));
				await expect(heading).not.toHaveText('');
				lines.add((await heading.textContent())!.trim());
				expect(await room(page), `${locale} at ${width}px: ${[...lines].at(-1)}`).toBe(held);
			}
			expect(lines.size).toBe(moments.length);
		}
	}

	// A line with a break is said in two beats, and is still one sentence to a screen reader.
	await page.setViewportSize({ width: 1280, height: 820 });
	await context.addCookies([{ name: 'PARAGLIDE_LOCALE', value: 'en', url: baseURL! }]);
	await page.clock.setFixedTime(new Date(2026, 10, 27, 14, 30));
	await page.goto('/');
	const heading = page.getByRole('heading', { level: 1, name: 'The best ideas come after lunch' });
	await expect(heading).toBeVisible();
	expect(await heading.evaluate((h1) => (h1 as HTMLElement).innerText)).toBe(
		'The best ideas\ncome after lunch'
	);
});

test('a tile’s row in the rail: its name has the whole row, and makes room for the ⋯ key only while the key shows', async ({
	page
}) => {
	const title = name('A name far too long for the rail to hold in one row');
	await startTile(page, 'document', title);
	const link = rail(page).getByRole('link', { name: title });
	const key = rail(page).getByRole('button', { name: `Actions for ${title}` });
	/** How far before the row's end the name's room ends, and whether the name is cut off. */
	const room = () =>
		link.evaluate((a) => {
			const words = a.querySelector<HTMLElement>('[data-name]')!;
			const row = a.closest('.rail-tile')!.getBoundingClientRect();
			return {
				before: Math.round(row.right - words.getBoundingClientRect().right),
				cut: words.scrollWidth > words.clientWidth
			};
		});
	/** The key's own room: its 24px, 3px to the row's end and 4px before it. */
	const kept = 31;
	const away = () => page.mouse.move(700, 400);

	// The open tile, not pointed at: its key shows, and the name is cut off before it.
	await away();
	await expect(key).toHaveCSS('opacity', '1');
	expect(await room()).toEqual({ before: kept, cut: true });

	// Another page is open and the row is not pointed at: no key, and the name runs to the
	// row's end, as far as the row's own edge lets it.
	await home(page);
	await away();
	await expect(key).toHaveCSS('opacity', '0');
	expect(await room()).toEqual({ before: 10, cut: true });

	// Pointed at: the key shows over the row's end, and the name has made room for it. It
	// begins where it began.
	const began = (await link.locator('[data-name]').boundingBox())!.x;
	await link.hover();
	await expect(key).toHaveCSS('opacity', '1');
	expect(await room()).toEqual({ before: kept, cut: true });
	expect((await link.locator('[data-name]').boundingBox())!.x).toBe(began);
	const words = (await link.locator('[data-name]').boundingBox())!;
	expect(words.x + words.width).toBeLessThanOrEqual((await key.boundingBox())!.x);

	// The key under the pointer opens the tile menu. With the pointer in the menu the key and
	// its room stay, and so they do under the row's right-click menu: the name does not move
	// while a menu of its row is open.
	const rename = page.getByRole('menuitem', { name: 'Rename' });
	for (const open of [() => key.click(), () => link.click({ button: 'right' })]) {
		await open();
		await rename.hover();
		await expect(key).toHaveCSS('opacity', '1');
		expect(await room()).toEqual({ before: kept, cut: true });
		await page.keyboard.press('Escape');
		await expect(page.getByRole('menu')).toHaveCount(0);
	}

	await link.click();
	await page.waitForURL(/\/a\//);
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
