import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
	deleteForGood,
	failOnPageErrors,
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
		const found = await new AxeBuilder({ page }).include('#side-panel').analyze();
		expect(
			found.violations.map((v) => v.id),
			`the empty panel, ${theme}`
		).toEqual([]);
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
		const found = await new AxeBuilder({ page }).include('#side-panel').analyze();
		expect(
			found.violations.map((v) => v.id),
			`the panel with threads, ${theme}`
		).toEqual([]);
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

test('a sheet, a board and a dashboard: a comment on the cells, a shape, a card', async ({
	page
}) => {
	test.setTimeout(120_000);
	// A sheet: about the selected cells, and a press on the thread selects them again.
	const sheet = name('Commented sheet');
	await startTile(page, 'sheet', sheet);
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
	await send(page, 'Are these right?');
	await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
	await panel(page).getByRole('button', { name: 'B1:B2' }).click();
	await expect(page.getByText('B1:B2').first()).toBeVisible();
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
	await startTile(page, 'dashboard', dashboard);
	await page.getByRole('button', { name: 'Add card' }).first().click();
	await page.getByRole('menuitem', { name: 'Text' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByLabel('Title').fill('Why');
	await dialog.getByRole('button', { name: 'Add card' }).click();
	await expect(dialog).toBeHidden();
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
