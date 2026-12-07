import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { startFakeMcp } from '../tests/fake-mcp.ts';
import {
	chooseFile,
	content,
	deleteForGood,
	exportTile,
	failOnPageErrors,
	home,
	importDashboard,
	importPage,
	checklist,
	name,
	rail,
	saved,
	slideBox,
	startTile,
	trashFromPage,
	writeSlide
} from './_lib.ts';

/*
 * The kinds beyond a document, a sheet and a board, as a person uses them: what each one's
 * screen is for, from an empty one to something kept. Each test makes what it needs under a
 * name of its own and deletes it for good at the end.
 */

failOnPageErrors();

test('a document: a comment stands beside its passage from its first frame on, and is kept', async ({
	page
}) => {
	test.setTimeout(60_000);
	const title = name('Notes');
	// Wide enough for the margin beside the paper.
	await page.setViewportSize({ width: 1600, height: 900 });
	await startTile(page, 'document', title);
	await page.locator('[data-slot="editor-textbox"]').click();
	for (let i = 1; i <= 12; i++) {
		await page.keyboard.type(`Paragraph ${i} has a few words.`);
		await page.keyboard.press('Enter');
	}
	const notes = page.getByRole('complementary', { name: 'Comments beside the text' });
	const addNote = async (passage: string, text: string) => {
		await page.getByText(passage).dblclick({ position: { x: 20, y: 10 } });
		await page.getByRole('button', { name: 'Add comment' }).first().click();
		await expect(page.getByPlaceholder('Write a comment')).toBeFocused();
		await page.getByPlaceholder('Write a comment').fill(text);
		await page.keyboard.press('Control+Enter');
		await expect(notes.getByText(text)).toBeVisible();
	};
	await addNote('Paragraph 2 ', 'The first note');

	// Every frame in which the second note is there, how far it stands from its passage.
	const passage = (await page.getByText('Paragraph 9 ').boundingBox())!.y;
	await page.evaluate((passage) => {
		const seen: number[] = [];
		Object.assign(window, { seen });
		const look = () => {
			const cards = document.querySelectorAll('aside[aria-label="Comments beside the text"] .slot');
			if (cards.length === 2)
				seen.push(Math.abs(cards[1].getBoundingClientRect().top - Math.round(passage)));
			requestAnimationFrame(look);
		};
		look();
	}, passage);
	await addNote('Paragraph 9 ', 'The second note');
	await page.waitForTimeout(400);
	const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
	expect(seen.length).toBeGreaterThan(5);
	expect(Math.max(...seen)).toBeLessThan(24);

	await page.reload();
	await expect(notes.getByText('The second note')).toBeVisible();
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a dashboard: its cards follow a sheet; no typed rows; edit, table, order, Undo', async ({
	page,
	context
}) => {
	// A sheet, empty for now, and a dashboard whose cards read it, as an agent puts them on.
	const chartTitle = name('Visits');
	const sheet = await startTile(page, 'sheet', chartTitle);
	const sheetUrl = page.url();
	const title = name('Dashboard');
	await importDashboard(page, title, [
		{ kind: 'bar', title: chartTitle, from: { sheet } },
		{ kind: 'stat', title: 'Latest visits', from: { sheet } }
	]);
	const dashboardUrl = page.url();
	const chart = page.getByRole('article', { name: chartTitle });
	// empty: the sheet has nothing in it yet; the card says so and links to it
	await expect(chart).toContainText('This part of the sheet is empty.');

	// The numbers are written in the sheet, and the card shows them.
	await chart.getByRole('link', { name: chartTitle }).click();
	await page.waitForURL((url) => url.href !== dashboardUrl);
	await content.sheet.write(page, 'Visits');
	for (const visits of ['1200', '1500', '1750']) {
		await page.keyboard.type(visits);
		await page.keyboard.press('Enter');
	}
	await saved(page);
	await page.goto(dashboardUrl);
	await expect(chart.getByRole('img', { name: chartTitle })).toBeVisible();

	// A number from the same sheet: its latest value, and the change from the row before.
	const number = page.getByRole('article', { name: 'Latest visits' });
	await expect(number).toContainText('1,750');
	// One column has no names for its rows: the change is from the row before.
	await expect(number).toContainText('from the row before');

	// Edit: a card reads data (typing numbers into it is not offered), and a range that is no
	// range is said under the field, and nothing is changed.
	await number.getByRole('button', { name: 'Actions for the card Latest visits' }).click();
	await page.getByRole('menuitem', { name: 'Edit' }).click();
	const editing = page.getByRole('dialog', { name: 'Edit card' });
	await expect(editing.getByRole('radio', { name: 'From a sheet' })).toBeChecked();
	await expect(editing.getByRole('radio', { name: 'From a query' })).toBeVisible();
	await expect(editing.getByRole('radio', { name: 'Typed here' })).toHaveCount(0);
	await editing.getByLabel('Range').fill('not a range');
	await editing.getByRole('button', { name: 'Save' }).click();
	await expect(editing.getByText('That range of cells isn’t valid.')).toBeVisible();
	await editing.getByRole('button', { name: 'Cancel' }).click();
	await expect(editing).toBeHidden();
	await expect(number).toContainText('1,750');

	// The numbers as a table, from the card's menu.
	await chart.getByRole('button', { name: `Actions for the card ${chartTitle}` }).click();
	await page.getByRole('menuitem', { name: 'Show as table' }).click();
	await expect(chart.getByRole('cell', { name: '1,750' })).toBeVisible();

	// It follows the sheet: a change there shows here without a reload.
	const other = await context.newPage();
	await other.goto(sheetUrl);
	await content.sheet.write(other, 'Sessions');
	await expect(chart.getByRole('columnheader', { name: 'Sessions' })).toBeVisible();
	await other.close();

	// Order: the second card moves before the first.
	await number.getByRole('button', { name: 'Actions for the card Latest visits' }).click();
	await page.getByRole('menuitem', { name: 'Move earlier' }).click();
	await expect(page.getByRole('article').first()).toHaveAccessibleName('Latest visits');

	// Dragged by its head, a card takes the place it is dropped at; dragged back, it is back.
	const head = (name: string) => page.getByRole('article', { name }).locator('header');
	await head('Latest visits').dragTo(page.getByRole('article', { name: chartTitle }), {
		targetPosition: { x: 600, y: 40 }
	});
	await expect(page.getByRole('article').first()).toHaveAccessibleName(chartTitle);
	await head('Latest visits').dragTo(page.getByRole('article', { name: chartTitle }), {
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

	// Edit: the card's sheet comes back chosen; going to Text and back keeps it.
	await number.getByRole('button', { name: 'Actions for the card Latest visits' }).click();
	await page.getByRole('menuitem', { name: 'Edit' }).click();
	await expect(editing.getByRole('combobox', { name: 'Sheet' })).toHaveText(chartTitle);
	await editing.getByLabel('Range').fill('A1:A3');
	await editing.getByRole('radio', { name: 'Text' }).click();
	await expect(editing.getByLabel('Range')).toBeHidden();
	await editing.getByRole('radio', { name: 'Number' }).click();
	await expect(editing.getByLabel('Range')).toHaveValue('A1:A3');
	await editing.getByRole('button', { name: 'Save' }).click();
	await expect(editing).toBeHidden();
	await expect(number).toContainText('1,500');
	await expect(number).toContainText(', A1:A3');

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

	// The sheet goes to the trash: both cards say so, with the way to other numbers.
	await page.goto(sheetUrl);
	await trashFromPage(page, chartTitle);
	await page.goto(dashboardUrl);
	await expect(page.getByRole('article', { name: chartTitle }).getByRole('alert')).toContainText(
		'isn’t there'
	);
	await expect(
		page
			.getByRole('article', { name: 'Latest visits' })
			.getByRole('button', { name: 'Choose numbers' })
	).toBeVisible();

	await trashFromPage(page, title);
	await deleteForGood(page, title);
	await deleteForGood(page, chartTitle);
});

test('a dashboard card sums a sheet up: per month by region, the largest first, and a column that goes', async ({
	page
}) => {
	// A sheet of sales, from a file: dates as a file writes them and as day.month.year.
	const sheetTitle = name('Sales');
	await home(page);
	await chooseFile(
		page,
		() => page.getByRole('region', { name: 'New' }).getByRole('button', { name: 'Import' }).click(),
		{
			name: `${sheetTitle}.csv`,
			text: 'Date,Region,Amount\n2026-01-15,EU,1200\n2026-01-20,US,300\n2026-02-03,EU,1750\n15.02.2026,US,500\n'
		}
	);
	await page.waitForURL(/\/a\/[a-z0-9]+$/);
	const sheetUrl = page.url();

	// Two cards that read it, as an agent puts them on; summed up here, in their dialog.
	const title = name('Summed');
	const sheet = sheetUrl.split('/a/')[1];
	await importDashboard(page, title, [
		{ kind: 'line', title: 'Amount per month', from: { sheet } },
		{ kind: 'table', title: 'Top region', from: { sheet } }
	]);
	const dashboardUrl = page.url();
	const dialog = page.getByRole('dialog', { name: 'Edit card' });
	const edit = async (card: string) => {
		await page
			.getByRole('article', { name: card })
			.getByRole('button', { name: `Actions for the card ${card}` })
			.click();
		await page.getByRole('menuitem', { name: 'Edit' }).click();
		await expect(dialog).toBeVisible();
	};
	// Each list is gone before the next one opens, so an option is never found twice.
	const choose = async (field: string, option: string) => {
		await dialog.getByRole('combobox', { name: field, exact: true }).click();
		await page.getByRole('option', { name: option, exact: true }).click();
		await expect(page.getByRole('listbox')).toHaveCount(0);
	};

	// A line per region, a point per month.
	await edit('Amount per month');
	await dialog.getByRole('radio', { name: 'Summed up' }).click();
	await choose('Column', 'Amount');
	await choose('Group by', 'Region');
	await choose('Per', 'Month');
	await choose('Date column', 'Date');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog).toBeHidden();
	const lines = page.getByRole('article', { name: 'Amount per month' });
	await expect(lines.getByRole('img', { name: 'Amount per month' })).toBeVisible();
	await expect(lines).toContainText('Sum of Amount, by Region, per month');
	await lines.getByRole('button', { name: 'Actions for the card Amount per month' }).click();
	await page.getByRole('menuitem', { name: 'Show as table' }).click();
	await expect(lines.getByRole('columnheader', { name: 'US' })).toBeVisible();
	await expect(lines.getByRole('row', { name: /2026-02/ })).toContainText('1,750');
	await expect(lines.getByRole('row', { name: /2026-02/ })).toContainText('500');

	// The region that sold most, alone.
	await edit('Top region');
	await dialog.getByRole('radio', { name: 'Summed up' }).click();
	await choose('Column', 'Amount');
	await choose('Group by', 'Region');
	await choose('Order', 'Largest first');
	await dialog.getByLabel('Rows at most').fill('1');
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog).toBeHidden();
	const top = page.getByRole('article', { name: 'Top region' });
	await expect(top.getByRole('cell', { name: '2,950' })).toBeVisible();
	await expect(top.getByRole('cell', { name: 'US' })).toHaveCount(0);

	// The date column is renamed in the sheet: the card it fed says so, with the way to Edit.
	await page.goto(sheetUrl);
	await content.sheet.write(page, 'Day');
	await saved(page);
	await page.goto(dashboardUrl);
	await expect(lines.getByRole('alert')).toContainText('isn’t in the sheet’s first row any more');
	await expect(lines.getByRole('button', { name: 'Choose numbers' })).toBeVisible();
	await expect(top.getByRole('cell', { name: '2,950' })).toBeVisible();

	await trashFromPage(page, title);
	await deleteForGood(page, title);
	await page.goto(sheetUrl);
	await trashFromPage(page, sheetTitle);
	await deleteForGood(page, sheetTitle);
});

test('a dashboard card runs a query through a connection: its answer, its failures with a retry, and the connection in Settings', async ({
	page
}) => {
	// A made-up database MCP server on this machine, which the app's server reaches.
	const db = await startFakeMcp();
	const dbName = name('DB');
	try {
		// Settings, Connections: a refusal is said under the field it is about, then it is added.
		await home(page);
		await page.keyboard.press('g');
		await page.keyboard.press('s');
		const settings = page.getByRole('dialog', { name: 'Settings' });
		await settings.getByRole('button', { name: 'Connections', exact: true }).click();
		// Agents has a „Name“ too, hidden while Connections is open: the visible one is ours.
		await settings.getByRole('textbox', { name: 'Name' }).fill(dbName);
		await settings.getByLabel('Address').fill('http://example.com/mcp');
		await settings.getByLabel('Token').fill('wrong');
		await settings.getByRole('button', { name: 'Add connection' }).click();
		await expect(settings.getByText('Use one that starts with https://')).toBeVisible();
		await settings.getByLabel('Address').fill(db.url);
		await settings.getByRole('button', { name: 'Add connection' }).click();
		await expect(settings.getByText('The server refused the token.')).toBeVisible();
		await settings.getByLabel('Token').fill('secret-token');
		await settings.getByRole('button', { name: 'Add connection' }).click();
		const row = settings.locator('[data-slot="item"]').filter({ hasText: dbName });
		await expect(row).toContainText('Runs queries with query');
		await expect(settings.getByLabel('Token')).toHaveValue('');
		await page.keyboard.press('Escape');
		await expect(settings).toBeHidden();

		// A card an agent put on as a note, made a line chart whose numbers are a query.
		const title = name('Queries');
		await importDashboard(page, title, [
			{ kind: 'text', title: 'Visits from the database', width: 2, text: '' }
		]);
		const note = page.getByRole('article', { name: 'Visits from the database' });
		await note
			.getByRole('button', { name: 'Actions for the card Visits from the database' })
			.click();
		await page.getByRole('menuitem', { name: 'Edit' }).click();
		const dialog = page.getByRole('dialog', { name: 'Edit card' });
		await dialog.getByRole('radio', { name: 'Line chart' }).click();
		await dialog.getByRole('radio', { name: 'From a query' }).click();
		await dialog.getByRole('combobox', { name: 'Connection' }).click();
		await page.getByRole('option', { name: dbName }).click();
		// One that would change the database is refused under the field, and nothing is saved.
		await dialog.getByLabel('SQL').fill('delete from traffic');
		await dialog.getByRole('button', { name: 'Save' }).click();
		await expect(dialog.getByText('Tiles runs only queries that read.')).toBeVisible();
		await dialog.getByLabel('SQL').fill('select month, visits from traffic order by month');
		await dialog.getByRole('button', { name: 'Save' }).click();
		await expect(dialog).toBeHidden();
		const card = page.getByRole('article', { name: 'Visits from the database' });
		await expect(card.getByRole('img', { name: 'Visits from the database' })).toBeVisible();
		await expect(card).toContainText(`From ${dbName}, ran`);
		await card
			.getByRole('button', { name: 'Actions for the card Visits from the database' })
			.click();
		await page.getByRole('menuitem', { name: 'Show as table' }).click();
		await expect(card.getByRole('cell', { name: '1,750' })).toBeVisible();
		expect(db.calls).toContain('select month, visits from traffic order by month');

		// The database refuses a query: the card says so, in the database's words, with a retry.
		await card
			.getByRole('button', { name: 'Actions for the card Visits from the database' })
			.click();
		await page.getByRole('menuitem', { name: 'Edit' }).click();
		const editing = page.getByRole('dialog', { name: 'Edit card' });
		await expect(editing.getByLabel('SQL')).toHaveValue(
			'select month, visits from traffic order by month'
		);
		await editing.getByLabel('SQL').fill('select * from nowhere');
		await editing.getByRole('button', { name: 'Save' }).click();
		const alert = card.getByRole('alert');
		await expect(alert).toContainText('The database couldn’t run the query.');
		await expect(alert).toContainText('relation "nowhere" does not exist');
		// The way that fixes it leads (the query, not another try), and the card still says
		// where it runs and when it last did.
		await expect(alert.getByRole('button').first()).toHaveText('Edit');
		await expect(card).toContainText(`From ${dbName}, ran`);

		// The server goes away: said on the card; once it is back, Try again brings the answer.
		db.set({ status: 503 });
		await card
			.getByRole('button', { name: 'Actions for the card Visits from the database' })
			.click();
		await page.getByRole('menuitem', { name: 'Edit' }).click();
		await editing.getByLabel('SQL').fill('select sum(visits) as total from traffic');
		await editing.getByRole('button', { name: 'Save' }).click();
		await expect(alert).toContainText('The database’s server didn’t answer.');
		await expect(alert.getByRole('button').first()).toHaveText('Try again');
		db.reset();
		await alert.getByRole('button', { name: 'Try again' }).click();
		await expect(card.getByRole('cell', { name: '4,450' })).toBeVisible();

		await trashFromPage(page, title);
		await deleteForGood(page, title);
	} finally {
		// The connection goes again, from Settings; the server stops.
		await home(page);
		await page.keyboard.press('g');
		await page.keyboard.press('s');
		const settings = page.getByRole('dialog', { name: 'Settings' });
		await settings.getByRole('button', { name: 'Connections', exact: true }).click();
		const row = settings.locator('[data-slot="item"]').filter({ hasText: dbName });
		if (await row.count()) {
			// Asked first: the token is kept nowhere, so it cannot come back by Undo.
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

test('an empty dashboard, page or kanban asks for the agent: one key copies the prompt that names the tile, and its id is not on the screen', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const asks = {
		dashboard: 'Ask your agent to fill this dashboard',
		page: 'Ask your agent to build this page',
		kanban: 'Ask your agent to keep its plan here'
	};
	for (const [kind, ask] of Object.entries(asks) as [keyof typeof asks, string][]) {
		const title = name(`Empty ${kind}`);
		const id = await startTile(page, kind, title);
		await expect(page.getByText(ask)).toBeVisible();
		// The words keep a reader's measure: the title on one line, the sentences on a few.
		const lines = (slot: string) =>
			page.locator(`[data-slot="${slot}"]`).evaluate((el) => {
				const style = getComputedStyle(el);
				return Math.round(el.getBoundingClientRect().height / parseFloat(style.lineHeight));
			});
		expect(await lines('empty-title')).toBe(1);
		expect(await lines('empty-description')).toBeLessThanOrEqual(3);
		// An id is nothing a person reads: the prompt is copied, never shown.
		await expect(page.getByRole('main').getByText(id, { exact: false })).toHaveCount(0);
		await page.getByRole('button', { name: 'Copy prompt', exact: true }).click();
		await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
		const line = await page.evaluate(() => navigator.clipboard.readText());
		expect(line).toContain(`“${title}”`);
		expect(line).toContain(`(id ${id})`);
		// Where the browser refuses the clipboard, the prompt stands there to be copied by hand.
		await page.evaluate(() => {
			navigator.clipboard.writeText = () => Promise.reject(new Error('refused'));
		});
		await page.getByRole('button', { name: /^(Copy prompt|Copied)$/ }).click();
		const main = page.getByRole('main');
		await expect(main.getByRole('alert')).toContainText('wasn’t copied');
		await expect(main.getByText(`(id ${id})`, { exact: false })).toBeVisible();
		await trashFromPage(page, title);
		await deleteForGood(page, title);
	}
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

test('a page: its data shared live, a link inside it stays; its script reaches neither the app nor any server with a request', async ({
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

	// A page that keeps what people enter, as an agent writes it.
	const title = name('Page');
	await importPage(page, title, checklist());
	// The app's own pages forbid a frame in them to load an address, and only this app may put
	// them into a frame (the desktop window does, for its tabs).
	expect((await page.request.get(page.url())).headers()['content-security-policy']).toBe(
		"frame-src 'none'; frame-ancestors 'self'"
	);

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

	await trashFromPage(page, title);
	await deleteForGood(page, title);

	// A link to a place on the page stays on the page.
	const long = name('Long page');
	await importPage(
		page,
		long,
		'<h1 id="top">Top</h1><p style="height: 1600px">A long page</p><a href="#top">Back to the top</a>'
	);
	await app.getByRole('link', { name: 'Back to the top' }).click();
	await expect(app.getByRole('heading', { name: 'Top' })).toBeInViewport();
	await expect(page.getByRole('alert')).toHaveCount(0);
	await trashFromPage(page, long);
	await deleteForGood(page, long);

	// A page whose script tries to get out.
	const probed = name('Probe');
	await importPage(page, probed, probe(elsewhere));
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

	await trashFromPage(page, probed);
	await deleteForGood(page, probed);
});

test('slides: from an empty deck to a show; a slide is written on itself, carries a chart, moves, goes and comes back', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const title = name('Slides');
	const id = await startTile(page, 'slides', title);
	// empty: the way to the first slide, and the prompt for an agent that drafts the deck
	await expect(page.getByText('No slides yet')).toBeVisible();
	await page.getByRole('button', { name: 'Copy prompt', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		`Draft the deck “${title}” in Tiles (id ${id}). It is already there and empty: don’t make a new one.`
	);
	await page.getByRole('button', { name: 'Add slide' }).click();
	// The slide is its own editor: the caret waits in a heading that says so in the slide's middle.
	const stage = page.locator('.stage');
	const slide = slideBox(page);
	await expect(slide).toBeFocused();
	const waiting = stage.locator('.is-editor-empty');
	await expect(waiting).toHaveAttribute('data-placeholder', 'Title');
	const ghost = await waiting.boundingBox();
	const empty = await stage.locator('.fit').boundingBox();
	expect(Math.abs(ghost!.y + ghost!.height / 2 - (empty!.y + empty!.height / 2))).toBeLessThan(4);

	// What is written picks the layout: a heading alone is a title slide.
	await page.keyboard.type('Hello team');
	await expect(stage.getByRole('heading', { name: 'Hello team' })).toBeVisible();
	await expect(stage.locator('[data-layout="title"]')).toBeVisible();

	// A second slide, with points, behind the first; the caret stays through the change of layout.
	const strip = page.getByRole('navigation', { name: 'Slides' });
	const tools = page.getByRole('toolbar', { name: 'Slide tools' });
	await strip.getByRole('button', { name: 'Add slide' }).click();
	await expect(slide).toBeFocused();
	await writeSlide(page, ['# Why now', '- Visits doubled', 'Sign-ups follow']);
	await expect(slide).toBeFocused();
	await expect(stage.getByRole('listitem')).toHaveCount(2);
	await expect(strip.getByRole('button', { name: 'Slide 2: Why now' })).toHaveAttribute(
		'aria-current',
		'true'
	);
	// The tools say what the line is, and change the words under the caret.
	await expect(tools.getByRole('button', { name: /^Block type/ })).toHaveText('Text');
	await expect(tools.getByRole('button', { name: 'Bulleted list' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await page.keyboard.press('Shift+Home');
	await tools.getByRole('button', { name: 'Bold' }).click();
	await expect(stage.locator('strong')).toHaveText('Sign-ups follow');
	await expect(slide).toBeFocused();
	await tools.getByRole('button', { name: 'Bold' }).click();
	await expect(stage.locator('strong')).toHaveCount(0);

	// A numbered list starts at the number written, and the thumbnail shows it.
	await writeSlide(page, ['# Why now', '3. Visits doubled', 'Sign-ups follow']);
	await expect(stage.locator('ol')).toHaveAttribute('start', '3');
	await expect(strip.locator('.thumb').nth(1).locator('.number')).toHaveText(['3.', '4.']);
	await writeSlide(page, ['# Why now', '- Visits doubled', 'Sign-ups follow']);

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
	await expect(strip.getByRole('button', { name: 'Slide 2: Why now' })).toHaveAttribute(
		'aria-current',
		'true'
	);

	// A chart on it, from rows typed here.
	await tools.getByRole('button', { name: 'Add a chart or table' }).click();
	const dialog = page.getByRole('dialog', { name: 'Add a chart or table' });
	await dialog.getByRole('radio', { name: 'Typed here' }).click();
	await dialog.getByRole('button', { name: 'Add a chart or table' }).click();
	await expect(dialog).toBeHidden();
	await expect(stage.getByRole('img', { name: 'Why now' })).toBeVisible();
	// The key says the slide has one, and holds what is done with it. Taken off at once, and
	// back with Undo.
	await tools.getByRole('button', { name: 'Chart or table' }).click();
	await page.getByRole('menuitem', { name: 'Remove the chart or table' }).click();
	await expect(stage.getByRole('img', { name: 'Why now' })).toHaveCount(0);
	await page
		.locator('[data-slot="toaster-item"]')
		.filter({ hasText: 'Bar chart, Slide 2' })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(stage.getByRole('img', { name: 'Why now' })).toBeVisible();

	// It moves before the first, goes with Remove, and comes back with Undo, in its place.
	await tools.getByRole('button', { name: 'Move earlier' }).click();
	await expect(strip.getByRole('button').first()).toHaveAccessibleName('Slide 1: Why now');
	await expect(strip.getByRole('button').first()).toHaveAttribute('aria-current', 'true');
	await tools.getByRole('button', { name: 'Remove slide' }).click();
	await expect(strip.getByRole('button', { name: /^Slide \d/ })).toHaveCount(1);
	await page
		.locator('[data-slot="toaster-item"]')
		.filter({ hasText: 'Slide 1: Why now' })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(strip.getByRole('button').first()).toHaveAccessibleName('Slide 1: Why now');
	await expect(strip.getByRole('button', { name: /^Slide \d/ })).toHaveCount(2);

	// Print: every slide is laid out once more as a page of its own, and the layer goes when the
	// print dialog closes. (The dialog is the browser's; here the page is told it has printed.)
	await page.evaluate(() => {
		window.print = () => {
			document.body.dataset.printed = String(document.querySelectorAll('.print-page').length);
		};
	});
	await exportTile(page, title, 'Print or save as PDF');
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

test('a kanban: from an empty board to columns and a card, the card moved with the keys, ticked, and kept', async ({
	page
}) => {
	test.setTimeout(60_000);
	const title = name('Plan');
	await startTile(page, 'kanban', title);
	const board = page.getByRole('region', { name: title, exact: true });
	const tools = page.getByRole('toolbar', { name: 'Tools' });
	const todo = board.getByRole('region', { name: 'To do', exact: true });
	const done = board.getByRole('region', { name: 'Done', exact: true });
	const card = (called: string) => board.getByRole('group', { name: called, exact: true });

	// empty: the kanban says what it is for, and its tools are there all the same
	await expect(board.getByText('Ask your agent to keep its plan here')).toBeVisible();
	await expect(tools.getByRole('button', { name: 'Undo' })).toBeDisabled();

	// Columns are named in a dialog, from the tools.
	for (const column of ['To do', 'Done']) {
		await tools.getByRole('button', { name: 'Add column' }).click();
		const dialog = page.getByRole('dialog', { name: 'New column' });
		await dialog.getByLabel('Name').fill(column);
		await dialog.getByRole('button', { name: 'Add column' }).click();
		await expect(dialog).toBeHidden();
		await expect(board.getByRole('heading', { name: column, exact: true })).toBeVisible();
	}
	await expect(board.getByText('Ask your agent to keep its plan here')).toHaveCount(0);

	// A card is typed under its column: Enter adds it and keeps the field, Escape leaves.
	await todo.getByRole('button', { name: 'Add a card to To do' }).click();
	const field = todo.getByRole('textbox', { name: 'Add a card to To do' });
	await expect(field).toBeFocused();
	await field.fill('Order pears');
	await field.press('Enter');
	await expect(todo.getByRole('group', { name: 'Order pears', exact: true })).toBeVisible();
	await expect(field).toHaveValue('');
	await field.press('Escape');
	await expect(field).toHaveCount(0);
	await expect(todo.getByRole('button', { name: 'Add a card to To do' })).toBeFocused();

	// With the keys: Space picks the card up, the arrow chooses the next column, Space puts it
	// down; each step is said, in the app's words, and the card keeps the keys.
	const said = board.locator('[aria-live="polite"]');
	await card('Order pears').focus();
	await page.keyboard.press('Space');
	await expect(said).toHaveText('Order pears picked up in To do.');
	await page.keyboard.press('ArrowRight');
	await expect(said).toHaveText('Order pears: Done, place 1 of 1.');
	await page.keyboard.press('Space');
	await expect(said).toHaveText('Order pears put down in Done, place 1 of 1.');
	await expect(done.getByRole('group', { name: 'Order pears', exact: true })).toBeVisible();
	await expect(todo.getByRole('group')).toHaveCount(0);
	await expect(card('Order pears')).toBeFocused();

	// The card that has the keys is the one the tools' menu is about: it becomes a task.
	await tools.getByRole('button', { name: 'Actions for the card Order pears' }).click();
	await page.getByRole('menuitem', { name: 'Turn into a task' }).click();
	const tick = done.getByRole('checkbox', { name: 'Order pears' });
	await expect(tick).not.toBeChecked();
	await tick.click();
	await expect(tick).toBeChecked();

	// One step back and forth again, from the tools.
	await tools.getByRole('button', { name: 'Undo' }).click();
	await expect(tick).not.toBeChecked();
	await tools.getByRole('button', { name: 'Redo' }).click();
	await expect(tick).toBeChecked();

	// Kept: the columns, the card where it was put, and its tick are there after a reload.
	await saved(page);
	await page.reload();
	await expect(board.getByRole('heading', { name: 'To do', exact: true })).toBeVisible();
	await expect(done.getByRole('checkbox', { name: 'Order pears' })).toBeChecked();
	await expect(todo.getByRole('group')).toHaveCount(0);

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
