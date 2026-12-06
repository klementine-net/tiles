import { expect, test } from '@playwright/test';
import { deleteForGood, failOnPageErrors, name, saved, startDocument, trashFromPage } from './_lib';

/*
 * A document's tools: flat in the tile's head and always there (no bar floats over the
 * selection). Each acts on what is selected in the paper and shows its state.
 */

failOnPageErrors();

test('a document’s tools stand in its head: block type, marks and a link act on the selection', async ({
	page
}) => {
	const title = name('Format');
	await startDocument(page, title);
	const tools = page.getByRole('toolbar', { name: 'Text format' });
	const paper = page.locator('[data-slot="editor-textbox"]');

	// The tools are there before anything is selected, and nothing floats over the paper.
	await expect(tools).toBeVisible();
	await expect(page.getByRole('toolbar')).toHaveCount(1);

	await paper.click();
	await page.keyboard.type('Plain words');
	await page.keyboard.press('Control+a');
	await expect(page.getByRole('toolbar')).toHaveCount(1);

	// A mark: the key is pressed in while the selection carries it.
	const bold = tools.getByRole('button', { name: 'Bold' });
	await bold.click();
	await expect(paper.locator('strong')).toHaveText('Plain words');
	await expect(bold).toHaveAttribute('data-state', 'on');
	// The press left the selection in the paper: typing goes on there.
	await expect(paper).toBeFocused();
	// A second press takes the mark off again, a third puts it back.
	await bold.click();
	await expect(paper.locator('strong')).toHaveCount(0);
	await expect(bold).toHaveAttribute('data-state', 'off');
	await bold.click();
	await expect(paper.locator('strong')).toHaveText('Plain words');

	// The block's kind, from the menu at the row's start.
	await tools.getByRole('button', { name: /^Block type/ }).click();
	await page.getByRole('menuitemradio', { name: 'Heading 2' }).click();
	await expect(paper.locator('h2')).toHaveText('Plain words');
	await expect(tools.getByRole('button', { name: 'Block type: Heading 2' })).toBeVisible();

	// A link: an address that is none is refused in words; a bare host gets its https.
	await page.keyboard.press('Control+a');
	await tools.getByRole('button', { name: 'Link' }).click();
	const address = page.getByRole('textbox', { name: 'Link address' });
	await address.fill('javascript:alert(1)');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('alert')).toContainText('not an address a link can lead to');
	await expect(paper.locator('a')).toHaveCount(0);
	await address.fill('example.com/plan');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(paper.locator('a')).toHaveAttribute('href', 'https://example.com/plan');
	// The link's key shows it; its field offers to take the link away again.
	await page.keyboard.press('Control+a');
	await tools.getByRole('button', { name: 'Link' }).click();
	await expect(address).toHaveValue('https://example.com/plan');
	await page.getByRole('button', { name: 'Remove' }).click();
	await expect(paper.locator('a')).toHaveCount(0);

	// A list from its key.
	await tools.getByRole('button', { name: 'Bulleted list' }).click();
	// (Everything is selected, the line and the empty one after it: each becomes an item.)
	await expect(paper.locator('ul li').first()).toContainText('Plain words');
	// With the caret in an item, the list's key shows it.
	await paper.locator('ul li').first().click();
	await expect(tools.getByRole('button', { name: 'Bulleted list' })).toHaveAttribute(
		'data-state',
		'on'
	);

	// The tile's name, its state and the keys of the panel beside it stand under it.
	const foot = page.locator('footer.bar');
	await expect(foot.getByRole('button', { name: 'Info', exact: true })).toBeVisible();
	await expect(page.locator('header.bar')).toHaveCount(0);

	await saved(page);
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
