import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { examplePage } from '../src/lib/kinds/page/example.ts';

/*
 * What the e2e files share: names of their own for what a test makes, the frame's landmarks,
 * starting a tile from ⌘K, and putting it in the trash and deleting it for good at the end.
 */

export const run = Math.random().toString(36).slice(2, 7);
export const name = (what: string) => `E2E ${what} ${run}`;

/**
 * An error thrown in the page fails the test, whatever the test checks: one thrown while ⌘K
 * closed stopped its exit and left the veil over the page. Call it once per test file.
 */
export function failOnPageErrors() {
	const pageErrors = new WeakMap<Page, Error[]>();
	test.beforeEach(({ page }) => {
		const errors: Error[] = [];
		pageErrors.set(page, errors);
		page.on('pageerror', (error) => errors.push(error));
	});
	test.afterEach(({ page }) => {
		expect(pageErrors.get(page)?.map((error) => error.message) ?? []).toEqual([]);
	});
}

export const rail = (page: Page) => page.getByRole('navigation', { name: 'Tiles' });
export const find = (page: Page) => page.getByRole('dialog', { name: 'Find' });

/** Home, with the workspace ready (the rail's way to all tiles is there once it is). */
export async function home(page: Page) {
	await page.goto('/');
	await expect(rail(page).getByRole('link', { name: 'All tiles' })).toBeVisible();
}

export async function openFind(page: Page) {
	await page.keyboard.press('Control+k');
	await expect(find(page)).toBeVisible();
	return find(page);
}

/**
 * Starts a tile from ⌘K with this title and waits for its page, and for ⌘K's veil to have
 * faded: until then it takes a click, as a person never clicks that fast.
 */
export async function startTile(
	page: Page,
	kind: 'document' | 'sheet' | 'board' | 'dashboard' | 'slides' | 'page' | 'kanban',
	title: string
) {
	await home(page);
	const dialog = await openFind(page);
	await dialog.getByPlaceholder('Find a tile, a folder or an action').fill(title);
	await dialog.getByRole('option', { name: `New ${kind} „${title}“` }).click();
	await page.waitForURL(/\/a\/[a-z0-9]+$/);
	await expect(page.locator('[data-slot="command-dialog-overlay"]')).toHaveCount(0);
	return page.url().split('/a/')[1];
}

/** Starts a document from ⌘K with this title and waits for its page. */
export async function startDocument(page: Page, title: string) {
	await startTile(page, 'document', title);
	await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
	return page.url().split('/a/')[1];
}

/**
 * From the tile's own page: its menu, by a right-click on its name in the bar. Returns the
 * menu, once its first row is there.
 */
export async function openTileMenu(page: Page, title: string) {
	await page.locator('footer.bar').getByText(title, { exact: true }).click({ button: 'right' });
	const menu = page.getByRole('menu');
	await expect(menu.getByRole('menuitem').first()).toBeVisible();
	return menu;
}

/** From the tile's own page: its menu → Export, and one of its ways where it has several. */
export async function exportTile(page: Page, title: string, way?: string) {
	await openTileMenu(page, title);
	await page.getByRole('menuitem', { name: 'Export', exact: true }).click();
	if (way) await page.getByRole('menuitem', { name: way, exact: true }).click();
}

/** From the tile's own page: its menu → Move to trash. */
export async function trashFromPage(page: Page, title: string) {
	await openTileMenu(page, title);
	await page.getByRole('menuitem', { name: 'Move to trash' }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/a/'));
}

/** A tile's row in the Trash (not the toast that may name it too). */
export const trashRow = (page: Page, title: string) =>
	page.locator('[data-slot="item"]').filter({ hasText: title });

export async function deleteForGood(page: Page, title: string) {
	await page.goto('/trash');
	const row = trashRow(page, title);
	await row.getByRole('button', { name: 'Delete for good' }).click();
	const confirm = page.getByRole('dialog', { name: `Delete „${title}“ for good?` });
	await confirm.getByRole('button', { name: 'Delete for good' }).click();
	await expect(confirm).toBeHidden();
	await expect(row).toHaveCount(0);
}

/** Waits until what was typed is saved (the bar no longer says Saving). */
export async function saved(page: Page) {
	await page.waitForTimeout(1000);
	await expect(page.getByText('Saving', { exact: true })).toHaveCount(0);
	await expect(page.getByText('Not saved', { exact: true })).toHaveCount(0);
}

/** Chooses a file in the system's chooser that `open` brings up. */
export async function chooseFile(
	page: Page,
	open: () => Promise<void>,
	file: { name: string; text: string }
) {
	const chooser = page.waitForEvent('filechooser');
	await open();
	await (
		await chooser
	).setFiles({
		name: file.name,
		mimeType: 'application/octet-stream',
		buffer: Buffer.from(file.text)
	});
}

/**
 * Brings a file in with Home's Import, as a person does with a file an agent or another Tiles
 * wrote, and waits for the tile it makes. Returns the tile's id.
 */
export async function importFile(page: Page, file: { name: string; text: string }) {
	await home(page);
	await chooseFile(
		page,
		() => page.getByRole('region', { name: 'New' }).getByRole('button', { name: 'Import' }).click(),
		file
	);
	await page.waitForURL(/\/a\/[a-z0-9]+$/);
	return page.url().split('/a/')[1];
}

/**
 * A page with this title and screen, as an agent writes it (an agent fills a page; a person
 * does not write its HTML in Tiles): its .html file, imported. Returns the tile's id.
 */
export const importPage = (page: Page, title: string, html: string) =>
	importFile(page, { name: 'page.html', text: `<title>${title}</title>\n${html}` });

/** A page that keeps what people enter: a list everyone ticks off. */
export const checklist = () =>
	examplePage({
		title: 'Shared checklist',
		hint: 'Everyone who has this page open sees the list as it changes.',
		placeholder: 'Add something',
		add: 'Add',
		empty: 'Nothing on the list yet.',
		remove: 'Remove'
	});

/**
 * A dashboard with this title and these cards, as an agent puts them on (a person edits cards,
 * an agent adds them): its file, imported. A card is `{ kind, title, from }` with `from` a
 * sheet (`{ sheet: id }`) or `{ kind: 'text', title, text }`. Returns the tile's id.
 */
export const importDashboard = (page: Page, title: string, cards: object[]) =>
	importFile(page, {
		name: 'cards.dashboard.json',
		text: JSON.stringify({ format: 'tiles-dashboard', title, version: 2, cards })
	});

/** The slide being worked on: it is its own editor. */
export const slideBox = (page: Page) => page.locator('.stage').getByRole('textbox');

/**
 * Writes the slide being worked on anew, as a person types it: line by line with Enter between
 * them. `# `, `- `, `1. ` and `> ` at a line's start do what they do in the editor (a
 * heading, a point, a number, a statement); a line after a point is the next point.
 */
export async function writeSlide(page: Page, lines: string[]) {
	await slideBox(page).click();
	await page.keyboard.press('Control+a');
	await page.keyboard.press('Delete');
	for (const [i, line] of lines.entries()) {
		if (i > 0) await page.keyboard.press('Enter');
		await page.keyboard.type(line);
	}
}

/** What a document says, what a sheet's A1 holds or what a deck's first slide says, and how to replace it. */
export const content = {
	document: {
		read: (page: Page) => page.locator('[data-slot="editor-textbox"]').innerText(),
		async write(page: Page, text: string) {
			await page.locator('[data-slot="editor-textbox"]').click();
			await page.keyboard.press('Control+a');
			await page.keyboard.type(text);
		}
	},
	sheet: {
		a1: (page: Page) =>
			page.locator('[role="row"][aria-rowindex="1"] [role="gridcell"][aria-colindex="1"]').first(),
		read: (page: Page) => content.sheet.a1(page).innerText(),
		async write(page: Page, text: string) {
			// The cell sits under the grid's own layers: pressed where it is, as a person does.
			const box = (await content.sheet.a1(page).boundingBox())!;
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
			// typed once the cell's field has the focus (a new sheet takes a moment to be ready)
			await expect(page.getByRole('textbox', { name: /^A1:/ })).toBeFocused();
			await page.keyboard.type(text);
			await page.keyboard.press('Enter');
			await expect(content.sheet.a1(page)).toHaveText(text);
		}
	},
	slides: {
		read: (page: Page) => slideBox(page).innerText(),
		async write(page: Page, text: string) {
			// A new deck has no slide yet: the first one is added, then written.
			const first = page.getByRole('main').getByRole('button', { name: 'Add slide' });
			const empty = page.getByText('No slides yet');
			// Once the deck has loaded it shows one of the two; asked earlier, an empty deck
			// looks like one with slides, and the slide never comes.
			await expect(empty.or(slideBox(page))).toBeVisible();
			if (await empty.isVisible()) await first.click();
			await writeSlide(page, [text]);
		}
	}
};

/** An agent of the test's own: a token made in Settings, and its calls at the agents' door. */
export async function connectAgent(page: Page, request: APIRequestContext, called: string) {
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
