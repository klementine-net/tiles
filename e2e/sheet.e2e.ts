import { expect, test, type Page } from '@playwright/test';
import {
	content,
	deleteForGood,
	failOnPageErrors,
	name,
	saved,
	startTile,
	trashFromPage
} from './_lib';

/*
 * A sheet as a person works on it: what is typed works out, the bar above shows what was
 * typed, the tools act on the selection and leave the keys with the grid, Undo takes a step
 * back, and what was typed is there after a reload.
 */

failOnPageErrors();

/**
 * A cell with something in it, by its row and column (counted from one, as a person does). An
 * empty cell is not drawn; the selected cell's own frame is a gridcell too, and is left out.
 */
const cell = (page: Page, row: number, col: number) =>
	page.locator(
		`[role="row"][aria-rowindex="${row}"] [role="gridcell"][aria-colindex="${col}"]:not([aria-selected])`
	);

/** The field on the selected cell: it has the keys while the grid does. */
const entry = (page: Page, at: string) =>
	page.getByRole('textbox', { name: new RegExp(`^${at}:`) });

test('a sheet: formulas work out, the bar shows what was typed, tools act on the selection, Undo, and it is kept', async ({
	page
}) => {
	const title = name('Sheet');
	await startTile(page, 'sheet', title);
	const tools = page.getByRole('toolbar', { name: 'Format' });
	const bar = page.getByRole('textbox', { name: /^What goes into/ });
	const selected = page.getByRole('status', { name: 'Selected cells' });

	// empty: the grid itself with no words over it, and the tools are there before anything is typed
	await expect(tools).toBeVisible();
	await expect(content.sheet.a1(page)).toBeVisible();
	await expect(page.getByText(/Nothing in this sheet/)).toHaveCount(0);

	// Two numbers and their sum, typed down column A: Enter keeps each and goes down.
	await content.sheet.write(page, '1200');
	await page.keyboard.type('300');
	await page.keyboard.press('Enter');
	await page.keyboard.type('=SUM(A1:A2)');
	await page.keyboard.press('Enter');
	await expect(cell(page, 3, 1)).toHaveText('1500');

	// Back on the sum: the bar shows the formula, the cell what it works out to.
	await page.keyboard.press('ArrowUp');
	await expect(selected).toHaveText('A3');
	await expect(bar).toHaveValue('=SUM(A1:A2)');

	// A mark from its key: the cell carries it, and the keys stay with the grid.
	const bold = tools.getByRole('button', { name: 'Bold' });
	await bold.click();
	await expect(cell(page, 3, 1)).toHaveAttribute('data-bold', 'true');
	await expect(bold).toHaveAttribute('data-state', 'on');
	await expect(entry(page, 'A3')).toBeFocused();

	// A number format from the menu; after it closes the grid has the keys again.
	await tools.getByRole('button', { name: 'Number format: Automatic' }).click();
	await page.getByRole('menuitemradio', { name: 'Euro' }).click();
	await expect(cell(page, 3, 1)).toHaveText('€1,500.00');
	await expect(tools.getByRole('button', { name: 'Number format: Euro' })).toBeVisible();
	await expect(entry(page, 'A3')).toBeFocused();
	await tools.getByRole('button', { name: 'Fewer decimal places' }).click();
	await tools.getByRole('button', { name: 'Fewer decimal places' }).click();
	await expect(cell(page, 3, 1)).toHaveText('€1,500');

	// Undo from its key takes back the last step only; Redo brings it again.
	await tools.getByRole('button', { name: 'Undo' }).click();
	await expect(cell(page, 3, 1)).toHaveText('€1,500.0');
	await tools.getByRole('button', { name: 'Redo' }).click();
	await expect(cell(page, 3, 1)).toHaveText('€1,500');

	// Typing in the bar is typing into the cell; Enter keeps it, goes down, and hands the keys back.
	await bar.click();
	await bar.fill('=A1*2');
	await page.keyboard.press('Enter');
	await expect(cell(page, 3, 1)).toHaveText('€2,400');
	await expect(selected).toHaveText('A4');
	await expect(entry(page, 'A4')).toBeFocused();

	// The keys' own Undo: the sum is back. Escape in an open cell drops what was typed.
	await page.keyboard.press('Control+z');
	await expect(cell(page, 3, 1)).toHaveText('€1,500');
	await page.keyboard.type('gone');
	await page.keyboard.press('Escape');
	await expect(cell(page, 4, 1)).toHaveCount(0);

	// A copied formula moves its references: A3 into B3 sums column B, which is empty.
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('Control+c');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Control+v');
	await expect(selected).toHaveText('B3');
	await expect(bar).toHaveValue('=SUM(B1:B2)');
	await expect(cell(page, 3, 2)).toHaveText('€0');

	// A range with Shift and the arrows, emptied with Delete: the words go, as one step.
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('Shift+ArrowRight');
	await expect(selected).toHaveText('A3:B3');
	await page.keyboard.press('Delete');
	await expect(cell(page, 3, 1)).toHaveCount(0);
	await expect(cell(page, 3, 2)).toHaveCount(0);
	await page.keyboard.press('Control+z');
	await expect(cell(page, 3, 1)).toHaveText('€1,500');
	await expect(cell(page, 3, 2)).toHaveText('€0');

	// Kept: after a reload the sheet is as it was left.
	await saved(page);
	await page.reload();
	await expect(cell(page, 1, 1)).toHaveText('1200');
	await expect(cell(page, 3, 1)).toHaveText('€1,500');
	await expect(cell(page, 3, 1)).toHaveAttribute('data-bold', 'true');

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a sheet: rows and columns are put in and taken out from the tools’ menu', async ({
	page
}) => {
	const title = name('Rows');
	await startTile(page, 'sheet', title);
	const tools = page.getByRole('toolbar', { name: 'Format' });
	const selected = page.getByRole('status', { name: 'Selected cells' });
	const menu = tools.getByRole('button', { name: 'Rows and columns' });

	// Three words down column A.
	await content.sheet.write(page, 'one');
	await page.keyboard.type('two');
	await page.keyboard.press('Enter');
	await page.keyboard.type('three');
	await page.keyboard.press('Enter');

	// On „two“, one cell: a row above it moves it and what is under it down, and the keys
	// are with the grid again, on the new row.
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('ArrowUp');
	await expect(selected).toHaveText('A2');
	await menu.click();
	await page.getByRole('menuitem', { name: 'Insert row above' }).click();
	await expect(cell(page, 1, 1)).toHaveText('one');
	await expect(cell(page, 2, 1)).toHaveCount(0);
	await expect(cell(page, 3, 1)).toHaveText('two');
	await expect(cell(page, 4, 1)).toHaveText('three');
	await page.keyboard.type('new');
	await page.keyboard.press('Enter');
	await expect(cell(page, 2, 1)).toHaveText('new');

	// Two columns selected: the menu says how many come in, and Undo takes them back as one step.
	await page.keyboard.press('Shift+ArrowRight');
	await expect(selected).toHaveText('A3:B3');
	await menu.click();
	await page.getByRole('menuitem', { name: 'Insert 2 columns left' }).click();
	await expect(cell(page, 3, 3)).toHaveText('two');
	await expect(cell(page, 3, 1)).toHaveCount(0);
	await tools.getByRole('button', { name: 'Undo' }).click();
	await expect(cell(page, 3, 1)).toHaveText('two');

	// Whole columns selected: the menu offers the columns' steps only.
	await page.keyboard.press('Control+Space');
	await expect(selected).toHaveText('A:B');
	await menu.click();
	await expect(page.getByRole('menuitem', { name: 'Delete 2 columns' })).toBeEnabled();
	await expect(page.getByRole('menuitem', { name: 'Delete row' })).toBeDisabled();
	await expect(page.getByRole('menuitem', { name: 'Insert row above' })).toBeDisabled();
	await page.keyboard.press('Escape');

	// A row taken out: what stood under it comes up.
	await page.keyboard.press('Escape');
	await menu.click();
	await page.getByRole('menuitem', { name: 'Delete row' }).click();
	await expect(cell(page, 3, 1)).toHaveText('three');
	await expect(cell(page, 4, 1)).toHaveCount(0);

	// Kept: after a reload the rows stand as they were left.
	await saved(page);
	await page.reload();
	await expect(cell(page, 1, 1)).toHaveText('one');
	await expect(cell(page, 2, 1)).toHaveText('new');
	await expect(cell(page, 3, 1)).toHaveText('three');

	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
