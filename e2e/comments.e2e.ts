import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
	deleteForGood,
	failOnPageErrors,
	home,
	importDashboard,
	name,
	startTile,
	trashFromPage,
	writeSlide
} from './_lib.ts';

/*
 * Comments, the same on every kind of tile: on a thing in the tile (a slide, a shape, cells, a
 * card) or on the whole tile, numbered, read and answered by an agent over the agents' door,
 * and resolved by a person. Each test makes its own tile and deletes it.
 */

failOnPageErrors();

const panel = (page: Page) => page.getByRole('complementary', { name: 'Comments' });
const field = (page: Page) => panel(page).getByRole('textbox', { name: 'New comment' });
const threads = (page: Page) => panel(page).locator('[data-thread]');

/**
 * The panel as axe finds it once it has come to rest: a colour still on its way from one theme
 * to the other has less contrast than it ends with, so the transitions finish first.
 */
async function panelFindings(page: Page): Promise<string[]> {
	await page
		.waitForFunction(
			() => document.getAnimations().every((animation) => animation.playState !== 'running'),
			undefined,
			{ timeout: 3000 }
		)
		.catch(() => undefined);
	const found = await new AxeBuilder({ page }).include('#side-panel').analyze();
	return found.violations.map((v) => v.id);
}

async function send(page: Page, words: string) {
	await field(page).fill(words);
	await field(page).press('Enter');
	await expect(threads(page).filter({ hasText: words })).toBeVisible();
}

/** An agent of the test's own: a token made in Settings, and its calls at the agents' door. */
async function agent(page: Page, request: APIRequestContext, called: string) {
	await page
		.getByRole('navigation', { name: 'Tiles' })
		.getByRole('button', { name: 'Settings' })
		.click();
	const settings = page.getByRole('dialog', { name: 'Settings' });
	await settings.getByRole('button', { name: 'Agents' }).click();
	await settings.locator('#token-name').fill(called);
	await settings.getByRole('button', { name: 'Create token' }).click();
	const lines = await settings
		.getByText(/Bearer tiles_[\w-]+/)
		.first()
		.innerText();
	const token = /Bearer (tiles_[\w-]+)/.exec(lines)![1];
	await page.keyboard.press('Escape');
	await expect(settings).toBeHidden();
	return {
		async call(tool: string, args: object) {
			const answer = await request.post('/mcp', {
				headers: { Authorization: `Bearer ${token}` },
				data: {
					jsonrpc: '2.0',
					id: 1,
					method: 'tools/call',
					params: { name: tool, arguments: args }
				}
			});
			return (await answer.json()).result.structuredContent;
		},
		/** The token is revoked again, so the workspace is as it was. */
		async leave() {
			await page
				.getByRole('navigation', { name: 'Tiles' })
				.getByRole('button', { name: 'Settings' })
				.click();
			await settings.getByRole('button', { name: 'Agents' }).click();
			const row = settings.locator('[data-slot="item"]').filter({ hasText: called });
			await row.getByRole('button', { name: 'Revoke' }).click();
			await expect(row.getByRole('button', { name: 'Revoke' })).toHaveCount(0);
			await page.keyboard.press('Escape');
		}
	};
}

test('a deck: a comment on a slide, its pin, the agent’s answer, resolved; one on the whole deck', async ({
	page,
	request
}) => {
	test.setTimeout(120_000);
	const title = name('Commented deck');
	const id = await startTile(page, 'slides', title);
	const claude = await agent(page, request, name('Agent'));
	await page.getByRole('button', { name: 'Add slide' }).click();
	await writeSlide(page, ['# Prices', '- A slice: 4.20 EUR']);
	const strip = page.getByRole('navigation', { name: 'Slides' });
	const tools = page.getByRole('toolbar', { name: 'Slide tools' });

	// From the slide's tools: the panel opens on its field, about this slide.
	await tools.getByRole('button', { name: 'Comment on this slide' }).click();
	await expect(field(page)).toBeFocused();
	await expect(panel(page).locator('.chip')).toHaveText('Slide 1: Prices');
	// No comments yet: the panel says what one is for.
	await expect(panel(page).getByText('No comments yet')).toBeVisible();
	for (const theme of ['light', 'dark'] as const) {
		await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
		expect(await panelFindings(page), `the empty panel, ${theme}`).toEqual([]);
	}
	await send(page, 'Write prices as 4.20 €.');
	// It has a number, a pin on the slide (in the strip and on the stage), and counts in the bar.
	await expect(threads(page).first().getByLabel('Comment 1')).toBeVisible();
	await expect(strip.getByRole('button', { name: /^Comment 1:/ })).toBeVisible();
	await expect(page.locator('.stage').getByRole('button', { name: /^Comment 1:/ })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Comments: 1 open comment' })).toBeVisible();
	// While something waits for the agent, the sentence to say to it stands there.
	await expect(panel(page).getByText(`Read the comments on “${title}” in Tiles`)).toBeVisible();

	// One on the whole deck: the picked slide is let go for it.
	await panel(page).getByRole('button', { name: 'Comment on the whole tile instead' }).click();
	await expect(panel(page).locator('.chip')).toHaveText('The whole tile');
	await send(page, 'End on what to do next.');
	await expect(panel(page).locator('.chip')).toHaveText('Slide 1: Prices');

	// The agent reads them, does the first and answers it.
	const read = await claude.call('comments_read', { artifactId: id });
	expect(read.open).toBe(2);
	expect(read.comments.map((c: { n: number; on: { kind: string } }) => [c.n, c.on.kind])).toEqual([
		[1, 'record'],
		[2, 'whole']
	]);
	const deck = await claude.call('slides_read', { artifactId: id });
	expect(read.comments[0].on.record).toBe(deck.slides[0].id);
	await claude.call('slides_edit', {
		artifactId: id,
		baseRev: deck.rev,
		update: [{ id: deck.slides[0].id, text: '# Prices\n\n- A slice: 4.20 €' }]
	});
	const answered = await claude.call('comment_answer', {
		artifactId: id,
		n: 1,
		text: 'Done: 4.20 €.'
	});
	expect(answered.status).toBe('answered');
	// The answer arrives under the agent's name, the thread says it is answered, the slide changed.
	const first = threads(page).filter({ hasText: 'Write prices as 4.20 €.' });
	await expect(first.getByText('Done: 4.20 €.')).toBeVisible();
	await expect(first.getByText('Answered')).toBeVisible();
	await expect(page.locator('.stage').getByRole('listitem')).toHaveText(['A slice: 4.20 €']);
	for (const theme of ['light', 'dark'] as const) {
		await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
		expect(await panelFindings(page), `the panel with threads, ${theme}`).toEqual([]);
	}

	// Only a person resolves: the pin goes, the thread folds away, the agent is refused.
	await first.getByRole('button', { name: 'Mark as resolved' }).click();
	await expect(strip.getByRole('button', { name: /^Comment 1:/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Comments: 1 open comment' })).toBeVisible();
	const again = await claude.call('comment_answer', { artifactId: id, n: 1, text: 'More.' });
	expect(again.code).toBe('note_resolved');

	// With the panel closed, a pin leads back to its thread. (The slide has none left: a new one.)
	await tools.getByRole('button', { name: 'Comment on this slide' }).click();
	await send(page, 'Bigger numbers.');
	await panel(page).getByRole('button', { name: 'Close' }).click();
	await expect(panel(page)).toBeHidden();
	await strip.getByRole('button', { name: /^Comment 3:/ }).click();
	await expect(threads(page).filter({ hasText: 'Bigger numbers.' })).toHaveAttribute(
		'data-selected',
		'true'
	);

	// A slide that is gone: its comment stays and says so.
	await tools.getByRole('button', { name: 'Remove slide' }).click();
	await expect(threads(page).filter({ hasText: 'Bigger numbers.' })).toContainText(
		'What it was about is no longer there.'
	);

	await claude.leave();
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a deck: a comment goes where the slide is pressed, and its pin stands at that place', async ({
	page
}) => {
	test.setTimeout(60_000);
	const title = name('Pointed deck');
	await startTile(page, 'slides', title);
	await page.getByRole('button', { name: 'Add slide' }).click();
	await writeSlide(page, ['# Prices', '- A slice: 4.20 EUR']);
	const strip = page.getByRole('navigation', { name: 'Slides' });
	const tools = page.getByRole('toolbar', { name: 'Slide tools' });
	const key = tools.getByRole('button', { name: 'Comment on this slide' });
	const hint = page.getByText('Click where the comment goes. Esc stops.');
	const stage = page.locator('.stage');
	const draft = stage.locator('.pin[data-state="draft"]');

	// The key asks for a comment on the slide and waits for a press on it; the key again stops.
	await key.click();
	await expect(hint).toBeVisible();
	await expect(key).toHaveAttribute('aria-pressed', 'true');
	await expect(panel(page).locator('.chip')).toHaveText('Slide 1: Prices');
	await key.click();
	await expect(hint).toHaveCount(0);

	// A press on the slide: the comment is at that place of it, and a pin without a number
	// stands there until it is sent. The slide's text is not written in by that press.
	const press = async () => {
		await key.click();
		await expect(hint).toBeVisible();
		const box = (await stage.boundingBox())!;
		await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.6);
	};
	await press();
	await expect(hint).toHaveCount(0);
	await expect(panel(page).locator('.chip')).toHaveText('A place on Slide 1: Prices');
	await expect(field(page)).toBeFocused();
	await expect(draft).toBeVisible();
	// The panel closed before the comment is sent: nothing is being written, and the pin goes.
	await panel(page).getByRole('button', { name: 'Close' }).click();
	await expect(draft).toHaveCount(0);
	await press();
	await expect(draft).toBeVisible();
	await send(page, 'Move this up.');
	await expect(draft).toHaveCount(0);
	const pin = stage.getByRole('button', { name: 'Comment 1: Move this up.' });
	await expect(pin).toBeVisible();
	// The pin's corner points at the place, as a part of the slide (the stage may have another
	// size by now: the panel is open beside it).
	const now = (await stage.boundingBox())!;
	const mark = (await pin.boundingBox())!;
	expect(Math.abs(mark.x - (now.x + now.width * 0.25))).toBeLessThan(8);
	expect(Math.abs(mark.y + mark.height - (now.y + now.height * 0.6))).toBeLessThan(8);
	// In the strip the slide has its one pin for all its comments.
	await expect(strip.getByRole('button', { name: /^Comment 1:/ })).toBeVisible();

	// Sent without a press, the comment is on the slide as a whole: its pin is in the corner.
	await key.click();
	await expect(hint).toBeVisible();
	await send(page, 'Shorter title.');
	await expect(hint).toHaveCount(0);
	await expect(stage.getByRole('button', { name: 'Comment 2: Shorter title.' })).toBeVisible();
	await expect(strip.getByRole('button', { name: '2 comments', exact: true })).toBeVisible();

	// A press on what the thread is on brings its slide back to the stage.
	await page.getByRole('button', { name: 'Add slide' }).click();
	await expect(pin).toHaveCount(0);
	await panel(page).getByRole('button', { name: 'A place on Slide 1: Prices' }).click();
	await expect(pin).toBeVisible();

	// Kept: after a reload the pin is at its place again.
	await page.reload();
	await expect(pin).toBeVisible();

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a board: a comment goes where the canvas is pressed, a place or a shape, and its pin stays there', async ({
	page
}) => {
	test.setTimeout(60_000);
	const board = name('Bubbles');
	await startTile(page, 'board', board);
	const tools = page.getByRole('toolbar', { name: 'Tools' });
	const key = tools.getByRole('button', { name: 'Add comment' });
	const hint = page.getByText('Click where the comment goes. Esc stops.');
	const area = (await page.getByRole('application', { name: 'Canvas' }).boundingBox())!;
	const draft = page.locator('.pin[data-state="draft"]');

	// Nothing is picked: the key waits for a press on the canvas. Escape, or the key again, stops.
	await key.click();
	await expect(hint).toBeVisible();
	await expect(key).toHaveAttribute('aria-pressed', 'true');
	await page.keyboard.press('Escape');
	await expect(hint).toHaveCount(0);
	await key.click();
	await key.click();
	await expect(hint).toHaveCount(0);

	// A press on the empty canvas: the comment is on that place, and a pin without a number
	// stands there until it is sent.
	const at = { x: area.x + 300, y: area.y + 200 };
	await key.click();
	await page.mouse.click(at.x, at.y);
	await expect(hint).toHaveCount(0);
	await expect(panel(page).locator('.chip')).toHaveText('A place on the board');
	await expect(field(page)).toBeFocused();
	await expect(draft).toBeVisible();
	await send(page, 'The counter goes here.');
	await expect(draft).toHaveCount(0);
	const pin = page.getByRole('button', { name: 'Comment 1: The counter goes here.' });
	await expect(pin).toBeVisible();
	// The pin's corner points at the place (the panel opened beside the canvas, so the canvas
	// is narrower now, and the place is where it was).
	const near = async (x: number, y: number) => {
		const box = (await pin.boundingBox())!;
		expect(Math.abs(box.x - x)).toBeLessThan(8);
		expect(Math.abs(box.y + box.height - y)).toBeLessThan(8);
	};
	await near(at.x, at.y);

	// It follows the view: the board moved by the wheel, the pin moves with it.
	await page.mouse.move(at.x + 80, at.y + 80);
	await page.mouse.wheel(0, 60);
	await expect.poll(async () => (await pin.boundingBox())!.y + 24).toBeLessThan(at.y - 30);
	// A press on what the thread is on brings the place back to the middle of the view.
	await panel(page).getByRole('button', { name: 'A place on the board' }).click();
	const seen = (await page.getByRole('application', { name: 'Canvas' }).boundingBox())!;
	await expect
		.poll(async () => Math.abs((await pin.boundingBox())!.x - (seen.x + seen.width / 2)))
		.toBeLessThan(12);

	// A press on a shape puts the comment on the shape, as picking it first does (an empty
	// rectangle is its outline: inside it is the board).
	await tools.getByRole('radio', { name: 'Rectangle' }).click();
	await page.mouse.move(seen.x + 60, seen.y + 60);
	await page.mouse.down();
	await page.mouse.move(seen.x + 200, seen.y + 160, { steps: 6 });
	await page.mouse.up();
	await expect(page.locator('.kd-shape')).toHaveCount(1);
	await page.keyboard.press('Escape');
	await key.click();
	await expect(hint).toBeVisible();
	await page.mouse.click(seen.x + 60, seen.y + 110);
	await expect(panel(page).locator('.chip')).toHaveText('A shape');
	await send(page, 'Rounder.');
	await expect(page.getByRole('button', { name: 'Comment 2: Rounder.' })).toBeVisible();

	// Kept: after a reload both pins are there again.
	await page.reload();
	await expect(
		page.getByRole('button', { name: 'Comment 1: The counter goes here.' })
	).toBeVisible();
	await expect(page.getByRole('button', { name: 'Comment 2: Rounder.' })).toBeVisible();

	await trashFromPage(page, board);
	await deleteForGood(page, board);
});

test('a sheet, a board and a dashboard: a comment on the cells, a shape, a card', async ({
	page,
	request
}) => {
	test.setTimeout(120_000);
	// A sheet: about the selected cells, and a press on the thread selects them again.
	const sheet = name('Commented sheet');
	const sheetId = await startTile(page, 'sheet', sheet);
	const claude = await agent(page, request, name('Agent'));
	/** What an agent is told a comment of the sheet is on. */
	const told = async (n: number) => {
		const read = await claude.call('comments_read', { artifactId: sheetId });
		return read.comments.find((c: { n: number }) => c.n === n).on;
	};
	const a1 = page
		.locator('[role="row"][aria-rowindex="1"] [role="gridcell"][aria-colindex="1"]')
		.first();
	const box = (await a1.boundingBox())!;
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Shift+ArrowDown');
	await page.getByRole('button', { name: 'Add comment' }).click();
	await expect(panel(page).locator('.chip')).toHaveText('B1:B2');
	await expect(field(page)).toBeFocused();
	// While it is written the cells carry a pin without a number, then the thread's.
	const flag = page.locator('.ks-pin-flag');
	await expect(flag).toHaveText('');
	await send(page, 'Are these right?');
	await expect(flag).toHaveText('1');
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	await panel(page).getByRole('button', { name: 'B1:B2' }).click();
	await expect(page.getByText('B1:B2').first()).toBeVisible();
	// With the panel closed, a press on the pin leads back to its thread and selects its cells.
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	await panel(page).getByRole('button', { name: 'Close' }).click();
	await expect(panel(page)).toBeHidden();
	await flag.click();
	const asked = threads(page).filter({ hasText: 'Are these right?' });
	await expect(asked).toHaveAttribute('data-selected', 'true');
	await expect(page.getByText('B1:B2').first()).toBeVisible();
	// A second thread on the same cells shares the pin; resolved, a thread has none.
	await page.getByRole('button', { name: 'Add comment' }).click();
	await send(page, 'And the units?');
	await expect(flag).toHaveText('×2');
	await asked.getByRole('button', { name: 'Mark as resolved' }).click();
	await expect(flag).toHaveText('2');
	// One cell takes a comment as a range does, and has a pin of its own.
	await page.mouse.click(box.x + box.width / 2, box.y + box.height * 3.5);
	await page.getByRole('button', { name: 'Add comment' }).click();
	await expect(panel(page).locator('.chip')).toHaveText('A4');
	await send(page, 'What goes here?');
	await expect(flag).toHaveText(['2', '3']);
	// A row put in above them (a press on the row's number, then the keys): each comment stays
	// on its cells, and is called by where they stand now.
	const rowNumber = page.locator('.ks-row-head');
	await rowNumber.first().click();
	await page.keyboard.press('Control+Alt+=');
	await expect(panel(page).getByRole('button', { name: 'B2:B3' })).toBeVisible();
	await expect(panel(page).getByRole('button', { name: 'A5' })).toBeVisible();
	await expect(flag).toHaveText(['2', '3']);
	// An agent is told where the cells stand now, once the row is kept; `about` keeps what they
	// were called.
	await expect.poll(async () => (await told(2)).detail).toBe('B2:B3');
	expect(await told(2)).toMatchObject({ kind: 'record', about: 'B1:B2', detail: 'B2:B3' });
	expect(await told(3)).toMatchObject({ kind: 'record', about: 'A4', detail: 'A5' });
	// The row of the one cell taken out: its comment is on nothing now, keeps the name it was
	// written under, and has no pin. Undo brings the row back, and the comment onto its cell.
	await rowNumber.nth(4).click();
	await page.keyboard.press('Control+Alt+-');
	await expect(panel(page).getByRole('button', { name: 'A5' })).toBeHidden();
	await expect(panel(page).getByRole('button', { name: 'A4' })).toBeVisible();
	await expect(panel(page).getByText('What it was about is no longer there.')).toBeVisible();
	await expect(flag).toHaveText(['2']);
	await expect.poll(async () => (await told(3)).detail).toBeUndefined();
	expect(await told(3)).toMatchObject({ kind: 'record', about: 'A4' });
	await page.keyboard.press('Control+z');
	await expect(panel(page).getByRole('button', { name: 'A5' })).toBeVisible();
	await expect(panel(page).getByText('What it was about is no longer there.')).toBeHidden();
	await expect(flag).toHaveText(['2', '3']);
	await claude.leave();
	await trashFromPage(page, sheet);
	await deleteForGood(page, sheet);

	// A board: nothing picked, so the board itself; the panel stays open from the sheet.
	const board = name('Commented board');
	await startTile(page, 'board', board);
	await expect(panel(page)).toBeVisible();
	await expect(panel(page).locator('.chip')).toHaveText('The whole tile');
	await send(page, 'Start with the counter.');
	await expect(page.getByRole('button', { name: 'Comments: 1 open comment' })).toBeVisible();
	await trashFromPage(page, board);
	await deleteForGood(page, board);

	// A dashboard: from a card's menu, about that card; its pin stands on the card.
	const dashboard = name('Commented dashboard');
	await importDashboard(page, dashboard, [{ kind: 'text', title: 'Why', text: '' }]);
	await page.getByRole('button', { name: 'Actions for the card Why' }).click();
	await page.getByRole('menuitem', { name: 'Comment' }).click();
	await expect(panel(page).locator('.chip')).toHaveText('Why');
	await expect(field(page)).toBeFocused();
	await send(page, 'Say it in one line.');
	await expect(
		page.locator('[data-card]').getByRole('button', { name: /^Comment 1:/ })
	).toBeVisible();
	await panel(page).getByRole('button', { name: 'Close' }).click();
	await trashFromPage(page, dashboard);
	await deleteForGood(page, dashboard);
});

test('a kanban an agent made: a card dragged to another column, a comment on it, and the agent’s edit at once', async ({
	page,
	request
}) => {
	test.setTimeout(120_000);
	const title = name('Agent’s kanban');
	await home(page);
	const claude = await agent(page, request, name('Kanban agent'));

	// The agent makes it, with ids of its own for what it will name again.
	const made = await claude.call('kanban_create', {
		title,
		columns: [
			{
				id: 'column:todo',
				name: 'To do',
				cards: ['Order pears', { id: 'card:jam', title: 'Cook jam', task: true }]
			},
			{ id: 'column:done', name: 'Done' }
		]
	});
	const id = made.artifactId as string;
	await page.goto(`/a/${id}`);
	const board = page.getByRole('region', { name: title, exact: true });
	const tools = page.getByRole('toolbar', { name: 'Tools' });
	const todo = board.getByRole('region', { name: 'To do', exact: true });
	const done = board.getByRole('region', { name: 'Done', exact: true });
	const pears = board.getByRole('group', { name: 'Order pears', exact: true });
	await expect(todo.getByRole('group')).toHaveCount(2);
	await expect(todo.getByRole('checkbox', { name: 'Cook jam' })).not.toBeChecked();

	// With the mouse: the card is carried from its column into the other.
	const from = (await pears.boundingBox())!;
	const to = (await done.boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(from.x + from.width / 2 + 20, from.y + from.height / 2 + 10, { steps: 4 });
	await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 12 });
	await page.mouse.up();
	await expect(done.getByRole('group', { name: 'Order pears', exact: true })).toBeVisible();
	await expect(todo.getByRole('group')).toHaveCount(1);

	// A comment from the tools is about the card that has the keys, by its title.
	await pears.click();
	await tools.getByRole('button', { name: 'Add comment' }).click();
	await expect(field(page)).toBeFocused();
	await expect(panel(page).locator('.chip')).toHaveText('Order pears');
	await send(page, 'How many?');
	// A press on what the thread is about gives that card the keys again.
	await todo.getByRole('group', { name: 'Cook jam', exact: true }).click();
	await panel(page).getByRole('button', { name: 'Order pears' }).click();
	await expect(pears).toBeFocused();

	// The agent reads the comment on the card and the board as the person left it.
	const read = await claude.call('comments_read', { artifactId: id });
	expect(read.comments[0]).toMatchObject({
		n: 1,
		text: 'How many?',
		status: 'open',
		on: { kind: 'record', about: 'Order pears' }
	});
	const kanban = await claude.call('kanban_read', { artifactId: id });
	expect(kanban.columns.map((column: { id: string }) => column.id)).toEqual([
		'column:todo',
		'column:done'
	]);
	expect(kanban.columns[1].cards).toMatchObject([
		{ id: read.comments[0].on.record, title: 'Order pears' }
	]);

	// Its edit is on the open screen at once: a card moved and ticked, one added.
	const edited = await claude.call('kanban_edit', {
		artifactId: id,
		baseRev: kanban.rev,
		addCards: [{ column: 'column:todo', title: 'Wash the jars' }],
		update: [{ id: 'card:jam', column: 'column:done', done: true }]
	});
	expect(edited.added.cards).toHaveLength(1);
	await expect(done.getByRole('checkbox', { name: 'Cook jam' })).toBeChecked();
	await expect(todo.getByRole('group', { name: 'Wash the jars', exact: true })).toBeVisible();

	// What it cannot do is refused under a code, and nothing is written: a card that is not
	// there, and a card someone changed since it read.
	const missing = await claude.call('kanban_edit', {
		artifactId: id,
		update: [{ id: 'card:none', title: 'Nothing' }]
	});
	expect(missing.code).toBe('kanban_card_not_found');
	const stale = await claude.call('kanban_edit', {
		artifactId: id,
		baseRev: kanban.rev,
		update: [{ id: 'card:jam', title: 'Cook quince jam' }]
	});
	expect(stale.code).toBe('changed_since_read');
	await expect(done.getByRole('checkbox', { name: 'Cook jam' })).toBeChecked();

	await panel(page).getByRole('button', { name: 'Close' }).click();
	await claude.leave();
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
