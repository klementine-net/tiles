import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import {
	chooseFile,
	content,
	deleteForGood,
	failOnPageErrors,
	home,
	name,
	rail,
	saved,
	startTile,
	trashFromPage
} from './_lib.ts';

/*
 * The kinds beyond a document, a sheet and a board, as a person uses them: what each one's
 * screen is for, from an empty one to something kept. Each test makes what it needs under a
 * name of its own and deletes it for good at the end.
 */

failOnPageErrors();

test('a dashboard: a card reads a sheet and follows it, a card keeps typed rows; table, order, Undo', async ({
	page,
	context
}) => {
	// A sheet to read, made from a file.
	const sheetTitle = name('Traffic');
	await home(page);
	await chooseFile(
		page,
		() => page.getByRole('region', { name: 'New' }).getByRole('button', { name: 'Import' }).click(),
		{ name: `${sheetTitle}.csv`, text: 'Month,Visits\nJan,1200\nFeb,1500\nMar,1750\n' }
	);
	await page.waitForURL(/\/a\/[a-z0-9]+$/);
	const sheetUrl = page.url();

	const title = name('Dashboard');
	await startTile(page, 'dashboard', title);
	// empty: what goes here, and the way to the first card
	await expect(page.getByText('Nothing on this dashboard yet')).toBeVisible();

	// The key that opens the menu of kinds: in the bar, and in the empty state while there is no card.
	const addKey = page.locator('button[aria-haspopup="menu"]', { hasText: 'Add card' });

	// A bar chart that reads the sheet.
	await addKey.last().click();
	await page.getByRole('menuitem', { name: 'Bar chart' }).click();
	const dialog = page.getByRole('dialog', { name: 'Add a card' });
	await dialog.getByLabel('Title').fill('Visits by month');
	await expect(dialog.getByRole('radio', { name: 'From a sheet' })).toBeChecked();
	await dialog.getByRole('combobox', { name: 'Sheet' }).click();
	await page.getByRole('option', { name: sheetTitle }).click();
	await dialog.getByRole('button', { name: 'Add card' }).click();
	await expect(dialog).toBeHidden();
	const chart = page.getByRole('article', { name: 'Visits by month' });
	await expect(chart.getByRole('img', { name: 'Visits by month' })).toBeVisible();
	await expect(chart.getByRole('link', { name: sheetTitle })).toBeVisible();

	// A number from rows typed here: the latest value, and the change from the row before.
	await addKey.click();
	await page.getByRole('menuitem', { name: 'Number' }).click();
	await dialog.getByLabel('Title').fill('Latest visits');
	await dialog.getByRole('radio', { name: 'Typed here' }).click();
	await dialog.getByLabel('Rows').fill('Month; Visits\nJan; 1.200,5\nFeb; 1500');
	await dialog.getByRole('button', { name: 'Add card' }).click();
	await expect(dialog).toBeHidden();
	const number = page.getByRole('article', { name: 'Latest visits' });
	await expect(number).toContainText('1,500');
	await expect(number).toContainText('since Jan');

	// Rows that are no table are said under the field, and nothing is added.
	await addKey.click();
	await page.getByRole('menuitem', { name: 'Table' }).click();
	await dialog.getByRole('radio', { name: 'Typed here' }).click();
	await dialog.getByLabel('Rows').fill('Only the column names');
	await dialog.getByRole('button', { name: 'Add card' }).click();
	await expect(dialog.getByText('Add at least one row under the column names.')).toBeVisible();
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole('article')).toHaveCount(2);

	// The numbers as a table, from the card's menu.
	await chart.getByRole('button', { name: 'Actions for the card Visits by month' }).click();
	await page.getByRole('menuitem', { name: 'Show as table' }).click();
	await expect(chart.getByRole('cell', { name: '1,750' })).toBeVisible();

	// It follows the sheet: a change there shows here without a reload.
	const other = await context.newPage();
	await other.goto(sheetUrl);
	await content.sheet.write(other, 'Period');
	await expect(chart.getByRole('columnheader', { name: 'Period' })).toBeVisible();
	await other.close();

	// Order: the second card moves before the first.
	await number.getByRole('button', { name: 'Actions for the card Latest visits' }).click();
	await page.getByRole('menuitem', { name: 'Move earlier' }).click();
	await expect(page.getByRole('article').first()).toHaveAccessibleName('Latest visits');

	// Dragged by its head, a card takes the place it is dropped at; dragged back, it is back.
	const head = (name: string) => page.getByRole('article', { name }).locator('header');
	await head('Latest visits').dragTo(page.getByRole('article', { name: 'Visits by month' }), {
		targetPosition: { x: 600, y: 40 }
	});
	await expect(page.getByRole('article').first()).toHaveAccessibleName('Visits by month');
	await head('Latest visits').dragTo(page.getByRole('article', { name: 'Visits by month' }), {
		targetPosition: { x: 20, y: 40 }
	});
	await expect(page.getByRole('article').first()).toHaveAccessibleName('Latest visits');

	// Remove takes it off at once; Undo puts it back in its place.
	await number.getByRole('button', { name: 'Actions for the card Latest visits' }).click();
	await page.getByRole('menuitem', { name: 'Remove card' }).click();
	await expect(page.getByRole('article')).toHaveCount(1);
	await page
		.locator('[data-slot="toaster-item"]')
		.filter({ hasText: 'Removed' })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(page.getByRole('article').first()).toHaveAccessibleName('Latest visits');

	// Edit: the rows come back as they are kept; going to Text and back keeps what is typed,
	// and saving without a change leaves the card as it was.
	await number.getByRole('button', { name: 'Actions for the card Latest visits' }).click();
	await page.getByRole('menuitem', { name: 'Edit' }).click();
	const editing = page.getByRole('dialog', { name: 'Edit card' });
	await expect(editing.getByLabel('Rows')).toHaveValue('Month, Visits\nJan, 1200.5\nFeb, 1500');
	await editing.getByLabel('Rows').fill('Month, Visits\nJan, 1200.5\nFeb, 1500\nMar, 1750');
	await editing.getByRole('radio', { name: 'Text' }).click();
	await expect(editing.getByLabel('Rows')).toBeHidden();
	await editing.getByRole('radio', { name: 'Number' }).click();
	await expect(editing.getByLabel('Rows')).toHaveValue(/Mar, 1750$/);
	await editing.getByRole('button', { name: 'Save' }).click();
	await expect(editing).toBeHidden();
	await expect(number).toContainText('1,750');
	await expect(number).toContainText('since Feb');

	// Undo still works after leaving: the card is removed, the person goes Home, then takes it
	// back from the toast, and it is on the dashboard again.
	await number.getByRole('button', { name: 'Actions for the card Latest visits' }).click();
	await page.getByRole('menuitem', { name: 'Remove card' }).click();
	await expect(page.getByRole('article')).toHaveCount(1);
	await rail(page).getByRole('link', { name: 'Home', exact: true }).click();
	await expect(page.getByRole('region', { name: 'New' })).toBeVisible();
	await page
		.locator('[data-slot="toaster-item"]')
		.filter({ hasText: 'Removed' })
		.getByRole('button', { name: 'Undo' })
		.click();
	// Back inside the app (a fresh load would cut the write off on its way).
	await page.goBack();
	await expect(page.getByRole('article')).toHaveCount(2);
	await expect(page.getByRole('article').first()).toHaveAccessibleName('Latest visits');

	// Kept: both are there after a reload, in that order.
	await saved(page);
	await page.reload();
	await expect(page.getByRole('article')).toHaveCount(2);
	await expect(page.getByRole('article').first()).toHaveAccessibleName('Latest visits');

	// The sheet goes to the trash: its card says so, the other carries on.
	const dashboardUrl = page.url();
	await page.goto(sheetUrl);
	await trashFromPage(page, sheetTitle);
	await page.goto(dashboardUrl);
	await expect(
		page.getByRole('article', { name: 'Visits by month' }).getByRole('alert')
	).toContainText('isn’t there');
	await expect(page.getByRole('article', { name: 'Latest visits' })).toContainText('1,750');

	await trashFromPage(page, title);
	await deleteForGood(page, title);
	await deleteForGood(page, sheetTitle);
});

/** A page whose script tries to reach the app around it and a server elsewhere, then says what happened. */
const probe = (elsewhere: string) => `<h1>Probe</h1>
<p id="out">running</p>
<script>
	(async () => {
		const out = [];
		try { await fetch('${elsewhere}/leak?fetch'); out.push('fetch went'); } catch { out.push('fetch blocked'); }
		try { out.push(parent.document ? 'parent open' : 'parent open'); } catch { out.push('parent blocked'); }
		try { localStorage.setItem('a', 'b'); out.push('storage open'); } catch { out.push('storage blocked'); }
		try { out.push(document.cookie === '' ? 'cookie empty' : 'cookie read'); } catch { out.push('cookie blocked'); }
		await new Promise((done) => { const img = new Image(); img.onload = img.onerror = done; img.src = '${elsewhere}/leak?img'; });
		navigator.sendBeacon('${elsewhere}/leak?beacon');
		try { await tile.data.set('Bad name!', 'k', 1); out.push('bad name kept'); } catch (e) { out.push('bad name ' + e.code); }
		document.getElementById('out').textContent = out.join(', ');
		setTimeout(() => { location.href = '${elsewhere}/leak?nav'; }, 600);
	})();
</script>`;

test('a page: an example to start from, its data shared live, its HTML edited; its script reaches neither the app nor any server with a request', async ({
	page,
	context
}) => {
	// Somewhere else: a server of its own that keeps every HTTP request that reaches it. None of
	// what a page tries may arrive there as a request. (What this cannot see: a host being
	// looked up or a connection being started; src/lib/kinds/page/frame.ts says what was found.)
	const reached: string[] = [];
	const server = createServer((request, response) => {
		reached.push(request.url ?? '');
		response.end('reached');
	});
	await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
	const elsewhere = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

	const title = name('Page');
	await startTile(page, 'page', title);
	// The app's own pages forbid a frame in them to load an address, and only this app may put
	// them into a frame (the desktop window does, for its tabs).
	expect((await page.request.get(page.url())).headers()['content-security-policy']).toBe(
		"frame-src 'none'; frame-ancestors 'self'"
	);

	// empty: what a page is, and a way to the first one that needs no agent
	await expect(page.getByText('This page has no screen yet')).toBeVisible();
	await page.getByRole('button', { name: 'Start from an example' }).click();
	const app = page.frameLocator('iframe');
	await expect(app.getByRole('heading', { name: 'Shared checklist' })).toBeVisible();
	await expect(app.getByText('Nothing on the list yet.')).toBeVisible();

	// What is added is kept with the page, under the name of who added it.
	await app.getByPlaceholder('Add something').fill('Oat milk');
	await app.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(app.getByRole('listitem')).toContainText('Oat milk');
	await expect(app.getByRole('listitem')).toContainText('Dev user');
	await saved(page);

	// Someone else with the page open sees it, and what they tick shows here without a reload.
	const other = await context.newPage();
	await other.goto(page.url());
	const theirs = other.frameLocator('iframe');
	await expect(theirs.getByRole('listitem')).toContainText('Oat milk');
	await theirs.getByRole('checkbox', { name: 'Oat milk' }).check();
	await expect(app.getByRole('checkbox', { name: 'Oat milk' })).toBeChecked();
	await other.close();

	// Kept: it is there after a reload.
	await saved(page);
	await page.reload();
	await expect(app.getByRole('checkbox', { name: 'Oat milk' })).toBeChecked();

	// Edit HTML, nothing typed, Save: nothing is written.
	const source = page.getByLabel('The page’s HTML');
	await page.getByRole('button', { name: 'Edit HTML' }).click();
	await expect(source).toHaveValue(/Shared checklist/);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(app.getByRole('checkbox', { name: 'Oat milk' })).toBeChecked();

	// A link to a place on the page stays on the page.
	await page.getByRole('button', { name: 'Edit HTML' }).click();
	await source.fill(
		'<h1 id="top">Top</h1><p style="height: 1600px">A long page</p><a href="#top">Back to the top</a>'
	);
	await page.getByRole('button', { name: 'Save' }).click();
	await app.getByRole('link', { name: 'Back to the top' }).click();
	await expect(app.getByRole('heading', { name: 'Top' })).toBeInViewport();
	await expect(page.getByRole('alert')).toHaveCount(0);

	// Leaving the editor drops what was typed, and Undo brings it back.
	await page.getByRole('button', { name: 'Edit HTML' }).click();
	await expect(source).toHaveValue(/Back to the top/);
	await source.fill(probe(elsewhere));
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(app.getByRole('heading', { name: 'Top' })).toBeVisible();
	await page
		.locator('[data-slot="toaster-item"]')
		.filter({ hasText: 'Changes discarded' })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(source).toHaveValue(/leak\?nav/);
	await page.getByRole('button', { name: 'Save' }).click();

	// The page's script reaches neither the app around it nor that server, and a name the
	// bridge does not take is refused with its code.
	await expect(app.locator('#out')).toHaveText(
		'fetch blocked, parent blocked, storage blocked, cookie blocked, bad name item_invalid'
	);
	// It then tries to load another address: the tile says so, and no request arrived.
	await expect(page.getByRole('alert')).toContainText('tried to open another address');
	expect(reached).toEqual([]);
	// What the page kept before is still there.
	await page.getByRole('button', { name: 'Show the page again' }).click();
	await expect(app.getByRole('heading', { name: 'Probe' })).toBeVisible();
	await expect(page.getByRole('alert')).toContainText('tried to open another address');
	expect(reached).toEqual([]);
	server.close();

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('slides: from an empty deck to a show; a slide is written as text, carries a chart, moves, goes and comes back', async ({
	page
}) => {
	const title = name('Slides');
	await startTile(page, 'slides', title);
	// empty: what a deck is made of, and the way to the first slide
	await expect(page.getByText('No slides yet')).toBeVisible();
	await page.getByRole('button', { name: 'Add slide' }).click();
	// A slide with nothing on it says so in its middle.
	const ghost = await page.locator('.stage .ghost').boundingBox();
	const empty = await page.locator('.stage .fit').boundingBox();
	expect(Math.abs(ghost!.y + ghost!.height / 2 - (empty!.y + empty!.height / 2))).toBeLessThan(4);

	// A slide is written as text and drawn from it: a heading alone is a title slide.
	const text = page.getByLabel('Text', { exact: true });
	await expect(text).toBeFocused();
	await text.fill('# Hello team');
	const stage = page.locator('.stage');
	await expect(stage.getByRole('heading', { name: 'Hello team' })).toBeVisible();
	await expect(stage.locator('[data-layout="title"]')).toBeVisible();

	// A second slide, with points, behind the first.
	const strip = page.getByRole('navigation', { name: 'Slides' });
	await strip.getByRole('button', { name: 'Add slide' }).click();
	await expect(text).toBeFocused();
	await text.fill('# Why now\n\n- Visits doubled\n- Sign-ups follow');
	await expect(stage.getByRole('listitem')).toHaveCount(2);
	await expect(page.getByText('Slide 2 of 2')).toBeVisible();
	await expect(strip.getByRole('button', { name: 'Slide 2: Why now' })).toHaveAttribute(
		'aria-current',
		'true'
	);

	// A numbered point shows the number written, and bullets under it do not count.
	await text.fill('# Why now\n\n3. Visits doubled\n   - in a month\n4. Sign-ups follow');
	await expect(stage.getByRole('listitem')).toHaveText([
		'3.Visits doubled',
		'in a month',
		'4.Sign-ups follow'
	]);
	await text.fill('# Why now\n\n- Visits doubled\n- Sign-ups follow');

	// Dragged in the strip, a slide takes the place it is dropped at; dragged back, it is back.
	const thumb = (label: string) =>
		strip.locator('.thumb', { has: page.getByRole('button', { name: label }) });
	await thumb('Slide 2: Why now').dragTo(thumb('Slide 1: Hello team'), {
		targetPosition: { x: 40, y: 8 }
	});
	await expect(strip.getByRole('button').first()).toHaveAccessibleName('Slide 1: Why now');
	await thumb('Slide 1: Why now').dragTo(thumb('Slide 2: Hello team'), {
		targetPosition: { x: 40, y: 80 }
	});
	await expect(strip.getByRole('button').first()).toHaveAccessibleName('Slide 1: Hello team');
	await expect(page.getByText('Slide 2 of 2')).toBeVisible();

	// A chart on it, from rows typed here.
	await page.getByRole('button', { name: 'Add a chart or table' }).click();
	const dialog = page.getByRole('dialog', { name: 'Add a chart or table' });
	await dialog.getByRole('radio', { name: 'Typed here' }).click();
	await dialog.getByRole('button', { name: 'Add a chart or table' }).click();
	await expect(dialog).toBeHidden();
	await expect(stage.getByRole('img', { name: 'Why now' })).toBeVisible();
	await expect(page.getByText('Bar chart on this slide')).toBeVisible();
	// Taken off at once, and back with Undo.
	await page.getByRole('button', { name: 'Remove the chart or table' }).click();
	await expect(stage.getByRole('img', { name: 'Why now' })).toHaveCount(0);
	await page
		.locator('[data-slot="toaster-item"]')
		.filter({ hasText: 'Bar chart, Slide 2' })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(stage.getByRole('img', { name: 'Why now' })).toBeVisible();

	// It moves before the first, goes with Remove, and comes back with Undo, in its place.
	await page.getByRole('button', { name: 'Move earlier' }).click();
	await expect(page.getByText('Slide 1 of 2')).toBeVisible();
	await expect(strip.getByRole('button').first()).toHaveAccessibleName('Slide 1: Why now');
	await page.getByRole('button', { name: 'Remove slide' }).click();
	await expect(page.getByText('Slide 1 of 1')).toBeVisible();
	await page
		.locator('[data-slot="toaster-item"]')
		.filter({ hasText: 'Slide 1: Why now' })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(strip.getByRole('button').first()).toHaveAccessibleName('Slide 1: Why now');
	await expect(page.getByText('Slide 1 of 2')).toBeVisible();

	// Print: every slide is laid out once more as a page of its own, and the layer goes when the
	// print dialog closes. (The dialog is the browser's; here the page is told it has printed.)
	await page.evaluate(() => {
		window.print = () => {
			document.body.dataset.printed = String(document.querySelectorAll('.print-page').length);
		};
	});
	await page.getByRole('button', { name: 'Download' }).click();
	await page.getByRole('menuitem', { name: 'Print or save as PDF' }).click();
	await expect(page.locator('body')).toHaveAttribute('data-printed', '2');
	await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
	await expect(page.locator('.print-layer')).toHaveCount(0);

	// The show: over the whole screen, stepped by keys, ended by Escape; the key that began it
	// has the focus again.
	await page.getByRole('button', { name: 'Present' }).click();
	const show = page.getByRole('dialog', { name: `${title}, presenting` });
	await expect(show.getByRole('heading', { name: 'Why now' })).toBeVisible();
	await page.keyboard.press('ArrowRight');
	await expect(show.getByRole('heading', { name: 'Hello team' })).toBeVisible();
	await expect(show.getByText('Slide 2 of 2')).toBeVisible();
	await page.keyboard.press('ArrowRight');
	await expect(show.getByText('Slide 2 of 2')).toBeVisible();
	// Enter presses the key that has the focus instead of stepping on: „Previous slide“ goes
	// back, and at the first slide it rests but keeps the focus, so the keys still reach the show.
	const previous = show.getByRole('button', { name: 'Previous slide' });
	await previous.focus();
	await page.keyboard.press('Enter');
	await expect(show.getByText('Slide 1 of 2')).toBeVisible();
	await expect(previous).toBeFocused();
	await expect(previous).toHaveAttribute('aria-disabled', 'true');
	await page.keyboard.press('Enter');
	await expect(show.getByText('Slide 1 of 2')).toBeVisible();
	// The app's own shortcuts rest during the show: „?“ opens no sheet, ⌘K no search.
	await page.keyboard.press('?');
	await page.keyboard.press('Control+k');
	await page.keyboard.press('End');
	await expect(show.getByText('Slide 2 of 2')).toBeVisible();
	// A step key pressed with the pointer hands the focus back, so Space goes on from there.
	await previous.click();
	await expect(show.getByText('Slide 1 of 2')).toBeVisible();
	await page.keyboard.press(' ');
	await expect(show.getByText('Slide 2 of 2')).toBeVisible();
	// So does a key that rests (the last slide's „Next“): the pointer never parks the focus on it.
	await show.getByRole('button', { name: 'Next slide' }).click({ force: true });
	await expect(show).toBeFocused();
	await expect(show.getByText('Slide 2 of 2')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(show).toBeHidden();
	await expect(page.getByRole('button', { name: 'Present' })).toBeFocused();
	// Nothing opened under the show while it ran.
	await expect(page.locator('[role="dialog"]')).toHaveCount(0);

	// Kept: both slides are there after a reload, in that order.
	await saved(page);
	await page.reload();
	await expect(strip.getByRole('button', { name: /^Slide \d/ })).toHaveCount(2);
	await expect(strip.getByRole('button').first()).toHaveAccessibleName('Slide 1: Why now');

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
