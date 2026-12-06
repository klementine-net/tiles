import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { deleteForGood, failOnPageErrors, name } from './_lib';

/*
 * The desktop window (src/routes/desktop): the rail at the left, full height and the window's
 * own; beside it a row of tabs with one page of the app per tab, each in a frame of its own
 * and without a rail. Driven here in Chrome at its own address; the desktop app shows the same
 * page in its window. The tests make their own tile and delete it.
 */

failOnPageErrors();

const strip = (page: Page) => page.getByRole('tablist', { name: 'Open tabs' });
const tabs = (page: Page) => strip(page).getByRole('tab');
/** The page of the tab in front. */
const front = (page: Page) => page.frameLocator('iframe[data-shown]');
/** The window's rail. */
const railOf = (page: Page) => page.getByRole('navigation', { name: 'Tiles' });
const paper = (page: Page) => front(page).locator('[data-slot="editor-textbox"]');
const selected = (page: Page) => strip(page).getByRole('tab', { selected: true });
/** Home in the tab in front: its key for a file is always there. */
const homeInTab = (page: Page) => front(page).getByRole('button', { name: 'Import' });

async function openWindow(page: Page) {
	await page.goto('/desktop');
	await expect(railOf(page).getByRole('link', { name: 'All tiles' })).toBeVisible();
	await expect(homeInTab(page)).toBeVisible();
}

/** Puts the keys into the page of the tab in front, as a press on it does. */
const intoTab = (page: Page) =>
	front(page)
		.locator('#content')
		.click({ position: { x: 6, y: 6 } });

/** Starts a document from ⌘K inside the tab in front. */
async function startDocumentInTab(page: Page, title: string) {
	await intoTab(page);
	await page.keyboard.press('Control+k');
	const find = front(page).getByRole('dialog', { name: 'Find' });
	await find.getByPlaceholder('Find a tile, a folder or an action').fill(title);
	await find.getByRole('option', { name: `New document „${title}“` }).click();
	await expect(front(page).getByRole('heading', { name: title }).first()).toBeVisible();
}

test('the desktop window: a tab keeps its page while another is in front; tabs open, close and come back', async ({
	page
}) => {
	test.setTimeout(90_000);
	const title = name('Tabs');
	await openWindow(page);

	// One tab on Home, in front. The rail is the window's: the tab's page has none.
	await expect(tabs(page)).toHaveCount(1);
	await expect(selected(page)).toHaveText('Home');
	await expect(railOf(page)).toHaveCount(1);
	await expect(front(page).getByRole('navigation', { name: 'Tiles' })).toHaveCount(0);

	// A document started in the tab: the tab takes its name, and the window's title follows.
	await startDocumentInTab(page, title);
	await expect(selected(page)).toHaveText(title);
	await expect(page).toHaveTitle(`${title} · Tiles`);
	await paper(page).click();
	await page.keyboard.type('Kept while away');
	// On the server before the tab is left (as `saved` in _lib waits, here inside the frame).
	await page.waitForTimeout(1000);
	await expect(front(page).getByText('Saving', { exact: true })).toHaveCount(0);
	await expect(front(page).getByText('Not saved', { exact: true })).toHaveCount(0);

	// „+“: a new tab on Home, in front, behind the last one.
	await page.getByRole('button', { name: 'New tab' }).click();
	await expect(tabs(page)).toHaveCount(2);
	await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true');
	await expect(homeInTab(page)).toBeVisible();

	// Ctrl + click on a tile: a tab behind this one; this tab stays in front.
	await front(page)
		.getByRole('link', { name: title })
		.first()
		.click({ modifiers: ['Control'] });
	await expect(tabs(page)).toHaveCount(3);
	await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true');
	// A plain click opens the tile in the tab itself.
	await front(page).getByRole('link', { name: title }).first().click();
	await expect(selected(page)).toHaveText(title);
	await expect(tabs(page)).toHaveCount(3);

	// Back to the first tab: its page was never left. What was typed is there, and Undo
	// still takes it back, which only an editor that stayed alive can do.
	await tabs(page).first().click();
	await expect(paper(page)).toContainText('Kept while away');
	await paper(page).click();
	for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');
	await expect(paper(page)).not.toContainText('Kept while away');

	// The keys, from inside a page: close the tab in front, open a new one, step through.
	await page.keyboard.press('Control+w');
	await expect(tabs(page)).toHaveCount(2);
	await front(page).getByRole('heading', { name: title }).first().click();
	await page.keyboard.press('Control+t');
	await expect(tabs(page)).toHaveCount(3);
	await expect(selected(page)).toHaveText('Home');
	await intoTab(page);
	await page.keyboard.press('Control+Tab');
	await expect(tabs(page).first()).toHaveAttribute('aria-selected', 'true');

	// The keys in the row itself: the arrows bring a tab forward, Delete closes it.
	await tabs(page).first().focus();
	await page.keyboard.press('ArrowRight');
	await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true');
	await expect(tabs(page).nth(1)).toBeFocused();
	await page.keyboard.press('Delete');
	await expect(tabs(page)).toHaveCount(2);

	// A restart: the same tabs, the same one in front.
	const before = await tabs(page).allInnerTexts();
	const inFront = await selected(page).innerText();
	await page.reload();
	await expect(tabs(page)).toHaveCount(before.length);
	await expect(selected(page)).toHaveText(inFront);
	expect(await tabs(page).allInnerTexts()).toEqual(before);

	// The middle button on a tab closes it; closing the last tab leaves a new one on Home.
	await tabs(page).first().click({ button: 'middle' });
	await expect(tabs(page)).toHaveCount(1);
	await tabs(page).first().click({ button: 'middle' });
	await expect(tabs(page)).toHaveCount(1);
	await expect(selected(page)).toHaveText('Home');

	// A tile dragged from the tab's list onto the rail's Trash, across the frame's edge: it goes
	// to the trash, and the window says so with a way back.
	await expect(homeInTab(page)).toBeVisible();
	await front(page)
		.getByRole('link', { name: title })
		.first()
		.dragTo(railOf(page).getByRole('link', { name: 'Trash' }));
	const said = page.locator('[data-slot="toaster-item"]').filter({ hasText: title });
	await expect(said).toBeVisible();
	await expect(front(page).getByRole('link', { name: title })).toHaveCount(0);

	// Clean up in the plain app: delete it for good.
	await page.goto('/trash');
	await deleteForGood(page, title);
});

test('a tab pinned from its right-click menu stands first with its pin and no close key, also after a restart', async ({
	page
}) => {
	await openWindow(page);
	// Two tabs, both on Home: the one behind is pinned from its own menu, not the one in front.
	await page.getByRole('button', { name: 'New tab' }).click();
	await expect(tabs(page)).toHaveCount(2);
	await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true');
	await tabs(page).first().click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Pin tab' }).click();
	const pinned = strip(page).locator('.tab[data-pinned]');
	await expect(pinned).toHaveCount(1);
	await expect(tabs(page).first().getByRole('img', { name: 'Pinned' })).toBeVisible();
	await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true');
	// It has no close key, and the middle button leaves it.
	await expect(pinned.locator('button[aria-hidden="true"]')).toHaveCount(0);
	await tabs(page).first().click({ button: 'middle' });
	await expect(tabs(page)).toHaveCount(2);

	// The other one pinned too goes after it; a restart keeps both, first.
	await tabs(page).nth(1).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Pin tab' }).click();
	await expect(pinned).toHaveCount(2);
	await page.reload();
	await expect(homeInTab(page)).toBeVisible();
	await expect(pinned).toHaveCount(2);

	// Unpinned from the same menu, it is a tab like the others again.
	await tabs(page).first().click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Unpin tab' }).click();
	await expect(pinned).toHaveCount(1);
	await expect(tabs(page).nth(1).getByRole('img', { name: 'Pinned' })).toHaveCount(0);
});

test('more tabs than fit: the row scrolls inside itself, the tab in front is in view, and the row’s end stays in the window', async ({
	page
}) => {
	test.setTimeout(60_000);
	// A narrow window, so a few tabs are already too many: every tab is a page of the app
	// that the local server has to load, and a dozen at once is more than it serves cleanly.
	await page.setViewportSize({ width: 900, height: 820 });
	await openWindow(page);
	const add = page.getByRole('button', { name: 'New tab' });
	// While there is room, a tab is as wide as the next whatever its title, and „New tab“ stands
	// right after the last one: the row is as wide as its tabs, never as wide as their titles.
	const lone = (await tabs(page).first().boundingBox())!;
	expect(lone.width).toBe(220);
	expect((await add.boundingBox())!.x - (lone.x + lone.width)).toBe(4);
	// With the last tab in front too: the row is not a pixel longer than its tabs.
	await add.click();
	await expect(homeInTab(page)).toBeVisible();
	const last = (await tabs(page).last().boundingBox())!;
	expect((await add.boundingBox())!.x - (last.x + last.width)).toBe(4);
	for (let i = 0; i < 6; i++) {
		await add.click();
		await expect(homeInTab(page)).toBeVisible();
	}
	await expect(tabs(page)).toHaveCount(8);
	await page.waitForLoadState('networkidle');
	const row = strip(page);
	const width = page.viewportSize()!.width;

	// The window itself does not scroll sideways, and „New tab“ is still in it.
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
		width
	);
	const key = (await add.boundingBox())!;
	expect(key.x + key.width).toBeLessThanOrEqual(width);
	// The row holds more than it shows; it shows the tab in front (the newest, at its end),
	// and its start fades, where tabs go on.
	const sizes = await row.evaluate((el) => ({ all: el.scrollWidth, shown: el.clientWidth }));
	expect(sizes.all).toBeGreaterThan(sizes.shown);
	await expect(selected(page)).toBeInViewport({ ratio: 1 });
	await expect(row).toHaveAttribute('data-more-start', 'true');
	await expect(row).not.toHaveAttribute('data-more-end');

	// The first tab, brought to the front from the keyboard, comes into view.
	await selected(page).focus();
	await page.keyboard.press('Home');
	await expect(tabs(page).first()).toHaveAttribute('aria-selected', 'true');
	await expect(tabs(page).first()).toBeInViewport({ ratio: 1 });
	await expect(row).toHaveAttribute('data-more-end', 'true');

	// A plain wheel over the row moves it sideways.
	const box = (await row.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.wheel(0, 240);
	await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);

	// A page that says something new about itself (here: it goes to the Trash) redraws the
	// row's names, but does not pull a row someone scrolled back to the tab in front.
	const scrolled = await row.evaluate((el) => el.scrollLeft);
	await railOf(page).getByRole('link', { name: 'Trash' }).click();
	await expect(front(page).getByRole('heading', { level: 1, name: 'Trash' })).toBeVisible();
	await expect(tabs(page).first()).toHaveAccessibleName('Trash');
	expect(await row.evaluate((el) => el.scrollLeft)).toBe(scrolled);

	// A tab held at the row's end: the row is carried along under it, to its last tab, and
	// that is where the tab lands.
	await row.evaluate((el) => (el.scrollLeft = 0));
	const carried = await tabs(page).first().getAttribute('id');
	const held = (await tabs(page).first().boundingBox())!;
	const rowBox = (await row.boundingBox())!;
	await page.mouse.move(held.x + held.width / 2, held.y + held.height / 2);
	await page.mouse.down();
	await page.mouse.move(rowBox.x + rowBox.width - 6, held.y + held.height / 2, { steps: 12 });
	await expect
		.poll(() => row.evaluate((el) => el.scrollLeft + el.clientWidth >= el.scrollWidth - 2))
		.toBe(true);
	await page.mouse.up();
	expect(await tabs(page).last().getAttribute('id')).toBe(carried);
	await expect(tabs(page).last()).toHaveAttribute('aria-selected', 'true');
	await expect(tabs(page).last()).toBeInViewport({ ratio: 1 });
});

test('a tab is dragged to another place and keeps its page; the keys move it too, Escape puts it back, the order is kept', async ({
	page
}) => {
	test.setTimeout(60_000);
	await openWindow(page);
	const add = page.getByRole('button', { name: 'New tab' });
	for (let i = 0; i < 2; i++) {
		await add.click();
		await expect(homeInTab(page)).toBeVisible();
	}
	const order = () => tabs(page).evaluateAll((all) => all.map((tab) => tab.id));
	const [a, b, c] = await order();
	const tab = (id: string) => page.locator(`#${id}`);
	const middle = async (id: string) => {
		const box = (await tab(id).boundingBox())!;
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	};

	// The first tab's page gets a mark that a reload would lose.
	await tab(a).click();
	await expect(tab(a)).toHaveAttribute('aria-selected', 'true');
	await front(page)
		.locator('body')
		.evaluate(() => ((window as unknown as { kept?: string }).kept = 'still here'));

	// Dragged to the row's end. On the way the pointer leaves the row for the page under it,
	// and is let go there: the tab holds the pointer.
	await tab(b).click();
	let from = await middle(a);
	let to = await middle(c);
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + 30, from.y, { steps: 3 });
	// It is a drag now: the tab came to the front and the row says it is being reordered.
	await expect(tab(a)).toHaveAttribute('aria-selected', 'true');
	await expect(strip(page)).toHaveAttribute('data-reordering', 'true');
	await page.mouse.move(to.x, to.y + 300, { steps: 8 });
	await page.mouse.up();
	expect(await order()).toEqual([b, c, a]);
	await expect(strip(page)).not.toHaveAttribute('data-reordering');
	await expect(tab(a)).toHaveAttribute('aria-selected', 'true');
	// Its page is the same page: nothing was loaded again.
	expect(
		await front(page)
			.locator('body')
			.evaluate(() => (window as unknown as { kept?: string }).kept)
	).toBe('still here');
	// Said for whoever does not see the row.
	await expect(page.locator('p[aria-live]').filter({ hasText: 'tab 3 of 3' })).toHaveCount(1);
	// No tab is left standing aside, once the dropped one has glided into its place.
	await expect
		.poll(() =>
			tabs(page).evaluateAll((all) =>
				all.map((el) => getComputedStyle(el.parentElement!).transform)
			)
		)
		.toEqual(['none', 'none', 'none']);

	// A press that does not move is still a press: the tab comes to the front, nothing moves.
	await tab(b).click();
	await expect(tab(b)).toHaveAttribute('aria-selected', 'true');
	expect(await order()).toEqual([b, c, a]);

	// From the row, with the keys: one place on. The tab keeps the focus, and the arrow keys
	// still go on from it.
	await tab(b).focus();
	await page.keyboard.press('Control+Shift+PageDown');
	expect(await order()).toEqual([c, b, a]);
	await expect(tab(b)).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await expect(tab(a)).toBeFocused();
	await expect(tab(a)).toHaveAttribute('aria-selected', 'true');
	// At the row's end it stays where it is.
	await page.keyboard.press('Control+Shift+PageDown');
	expect(await order()).toEqual([c, b, a]);

	// From inside the page of the tab in front, the same keys move that tab.
	await intoTab(page);
	await page.keyboard.press('Control+Shift+PageUp');
	await expect.poll(order).toEqual([c, a, b]);

	// Escape during a drag puts the tab back.
	from = await middle(c);
	to = await middle(b);
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 6 });
	await expect(strip(page)).toHaveAttribute('data-reordering', 'true');
	await page.keyboard.press('Escape');
	await expect(strip(page)).not.toHaveAttribute('data-reordering');
	await page.mouse.up();
	expect(await order()).toEqual([c, a, b]);

	// × still closes a tab, and what is left keeps its order after the window is opened again.
	await tab(a).click();
	await tab(a).locator('..').getByRole('button', { includeHidden: true }).last().click();
	expect(await order()).toEqual([c, b]);
	await page.reload();
	await expect(homeInTab(page)).toBeVisible();
	expect(await order()).toEqual([c, b]);
});

test('the rail is the window’s: its places open in the tab in front or a new tab, its keys act on that tab', async ({
	page
}) => {
	await openWindow(page);

	// A place: shown in the tab in front, which the rail then marks.
	await railOf(page).getByRole('link', { name: 'Trash' }).click();
	await expect(selected(page)).toHaveText('Trash');
	await expect(tabs(page)).toHaveCount(1);
	await expect(railOf(page).getByRole('link', { name: 'Trash' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	// Ctrl + click on a place: a tab of its own, behind this one.
	await railOf(page)
		.getByRole('link', { name: 'Home' })
		.click({ modifiers: ['Control'] });
	await expect(tabs(page)).toHaveCount(2);
	await expect(selected(page)).toHaveText('Trash');
	// The rail follows the tab in front.
	await tabs(page).nth(1).click();
	await expect(railOf(page).getByRole('link', { name: 'Home' })).toHaveAttribute(
		'aria-current',
		'page'
	);

	// Search and Settings open over the page of the tab in front.
	await railOf(page).getByRole('button', { name: 'Search' }).click();
	const find = front(page).getByRole('dialog', { name: 'Find' });
	await expect(find).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(find).toBeHidden();
	await railOf(page).getByRole('button', { name: 'Settings' }).click();
	const settings = front(page).getByRole('dialog', { name: 'Settings' });
	// The tab keys are listed, because here there are tabs.
	await settings.getByRole('button', { name: 'Keyboard shortcuts' }).click();
	await expect(settings.getByText('Close tab')).toBeVisible();
	await expect(settings.getByText('Next tab')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(settings).toBeHidden();

	// The key that hides the rail, pressed inside a page, hides the window's rail; the key at
	// the start of the row brings it back.
	await intoTab(page);
	await page.keyboard.press('Control+\\');
	await expect(railOf(page)).toBeHidden();
	await page.getByRole('button', { name: 'Show sidebar' }).click();
	await expect(railOf(page)).toBeVisible();

	// The rail's edge sets its width, also when the pointer goes over a tab's page on the way.
	const edge = railOf(page).getByRole('separator');
	const width = Number(await edge.getAttribute('aria-valuenow'));
	const box = (await edge.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + 200);
	await page.mouse.down();
	await page.mouse.move(box.x + 70, box.y + 220, { steps: 6 });
	await page.mouse.up();
	expect(Number(await edge.getAttribute('aria-valuenow'))).toBeGreaterThan(width + 40);
	// Put back for the next test (the width is kept on the device).
	await edge.focus();
	await page.keyboard.press('Home');
});

test('a tile moved to the trash from its tab, from the window’s rail or by a drop leaves its page in the tab', async ({
	page
}) => {
	test.setTimeout(60_000);
	await openWindow(page);
	// What a page says of a tile that is in the trash: never shown here, the page leaves first.
	const gone = front(page).getByText('This tile isn’t here');
	const trash = page.getByRole('menuitem', { name: 'Move to trash' });

	// From its tab's menu: the menu is the window's, the tile's page is the tab's.
	const fromTab = name('Trashed from its tab');
	await startDocumentInTab(page, fromTab);
	await selected(page).click({ button: 'right' });
	await trash.click();
	await expect(homeInTab(page)).toBeVisible();
	await expect(gone).toHaveCount(0);

	// From its row in the window's rail.
	const fromRail = name('Trashed from the rail');
	await startDocumentInTab(page, fromRail);
	await railOf(page)
		.getByRole('button', { name: `Actions for ${fromRail}` })
		.click();
	await trash.click();
	await expect(homeInTab(page)).toBeVisible();
	await expect(gone).toHaveCount(0);

	// Dropped on the rail's Trash while it is the page in front.
	const dropped = name('Dropped while open');
	await startDocumentInTab(page, dropped);
	await railOf(page)
		.getByRole('link', { name: dropped, exact: true })
		.dragTo(railOf(page).getByRole('link', { name: 'Trash' }));
	await expect(homeInTab(page)).toBeVisible();
	await expect(gone).toHaveCount(0);

	// Clean up in the plain app: delete them for good.
	for (const title of [fromTab, fromRail, dropped]) await deleteForGood(page, title);
});

test('the window’s own page never leaves: a move away from it is shown in the tab in front', async ({
	page
}) => {
	await openWindow(page);
	// A link in the window's page that the rail does not handle, as any stray one would be.
	await page.evaluate(() => {
		const link = document.createElement('a');
		link.href = '/trash';
		link.textContent = 'A stray link';
		link.id = 'stray';
		document.body.append(link);
	});
	await page.locator('#stray').click();
	await expect(selected(page)).toHaveText('Trash');
	expect(new URL(page.url()).pathname).toBe('/desktop');
	await expect(strip(page)).toBeVisible();
});

test('the desktop window: Back undoes the last move, and the tab it happened in comes to the front', async ({
	page
}) => {
	await openWindow(page);
	// A move in the first tab: Home, then the Trash.
	await railOf(page).getByRole('link', { name: 'Trash' }).click();
	await expect(selected(page)).toHaveText('Trash');
	// Another tab in front.
	await page.getByRole('button', { name: 'New tab' }).click();
	await expect(tabs(page).nth(1)).toHaveAttribute('aria-selected', 'true');
	await expect(homeInTab(page)).toBeVisible();

	// Back, by the key the rail carries in the desktop window.
	await railOf(page).getByRole('button', { name: 'Back' }).click();
	// The first tab is in front again, back on Home; the second tab is still there.
	await expect(tabs(page).first()).toHaveAttribute('aria-selected', 'true');
	await expect(tabs(page).first()).toHaveText('Home');
	await expect(tabs(page)).toHaveCount(2);
});

test('the window and its tabs listen to each other only: a sandboxed frame inside a tab can steer neither', async ({
	page
}) => {
	await openWindow(page);
	await expect(tabs(page)).toHaveCount(1);
	// What a page tile is to the window: a frame without an origin, inside a tab's page, running
	// a script. It says a tab's words to the window, and the window's words to the tab's page.
	await front(page)
		.locator('body')
		.evaluate((body) => {
			const frame = document.createElement('iframe');
			frame.setAttribute('sandbox', 'allow-scripts');
			frame.srcdoc = `<script>
				for (const to of [top, parent]) {
					to.postMessage({ bridge: 'tiles-tabs', type: 'key', key: 'new' }, '*');
					to.postMessage({ bridge: 'tiles-tabs', type: 'key', key: 'rail' }, '*');
					to.postMessage({ bridge: 'tiles-tabs', type: 'open', url: '/trash', background: false }, '*');
					to.postMessage({ bridge: 'tiles-tabs', type: 'here', url: '/trash', title: 'Taken over', traversal: true }, '*');
					to.postMessage({ bridge: 'tiles-tabs', type: 'go', url: '/trash' }, '*');
					to.postMessage({ bridge: 'tiles-tabs', type: 'do', what: 'find' }, '*');
				}
			</script>`;
			body.append(frame);
		});
	await page.waitForTimeout(800);
	await expect(tabs(page)).toHaveCount(1);
	await expect(selected(page)).toHaveText('Home');
	await expect(railOf(page)).toBeVisible();
	await expect(homeInTab(page)).toBeVisible();
	await expect(front(page).getByRole('dialog')).toHaveCount(0);
	// The tab's own page is heard: the same word from it opens a tab.
	await front(page)
		.locator('body')
		.evaluate(() =>
			parent.postMessage({ bridge: 'tiles-tabs', type: 'key', key: 'new' }, location.origin)
		);
	await expect(tabs(page)).toHaveCount(2);
});

test('a page of the app in a browser has its own rail and no tabs, and lists no tab keys', async ({
	page
}) => {
	await page.goto('/');
	const plain = page.getByRole('navigation', { name: 'Tiles' });
	await expect(plain.getByRole('link', { name: 'All tiles' })).toBeVisible();
	await expect(page.getByRole('tablist', { name: 'Open tabs' })).toHaveCount(0);
	// No Back and Forward in the rail: the browser has its own.
	await expect(plain.getByRole('button', { name: 'Back' })).toHaveCount(0);
	await plain.getByRole('button', { name: 'Settings' }).click();
	const settings = page.getByRole('dialog', { name: 'Settings' });
	await settings.getByRole('button', { name: 'Keyboard shortcuts' }).click();
	await expect(settings.getByText('Find a tile or run an action')).toBeVisible();
	await expect(settings.getByText('Close tab')).toHaveCount(0);
});

for (const theme of ['light', 'dark'] as const) {
	test(`the desktop window passes axe in ${theme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: theme });
		await page.addInitScript((t) => localStorage.setItem('tiles.theme', t), theme);
		await openWindow(page);
		// Two tabs, so the row holds one in front and one behind.
		await page.getByRole('button', { name: 'New tab' }).click();
		await expect(tabs(page)).toHaveCount(2);
		await expect(homeInTab(page)).toBeVisible();
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
			.analyze();
		expect(
			violations.flatMap((v) => v.nodes.map((node) => `${v.id}: ${node.target.join(' ')}`))
		).toEqual([]);
	});
}

test('the desktop window: a page the shell brings forward comes in its tab, else in a new one', async ({
	page
}) => {
	await openWindow(page);
	const show = (url: string) =>
		page.evaluate((detail) => {
			window.dispatchEvent(new CustomEvent('tiles:show', { detail }));
		}, url);
	// The Trash stands in for a tile: any page of the app is brought the same way.
	await show('/trash');
	await expect(tabs(page)).toHaveCount(2);
	await expect(selected(page)).toHaveText('Trash');
	await expect(front(page).getByRole('heading', { level: 1, name: 'Trash' })).toBeVisible();
	await show('/');
	await expect(selected(page)).toHaveText('Home');
	await show('/trash');
	await expect(selected(page)).toHaveText('Trash');
	await expect(tabs(page)).toHaveCount(2);
	// Not a page of this app: nothing moves.
	await show('https://example.com/');
	await show('//example.com');
	await expect(tabs(page)).toHaveCount(2);
	await expect(selected(page)).toHaveText('Trash');
});
