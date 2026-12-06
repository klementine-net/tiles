import { readFileSync } from 'node:fs';
import http from 'node:http';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import type { Kind } from '../../src/lib/kinds/records.ts';
import { endCopy, sendCopy, type CopyToSend } from '../../src/lib/share/service.ts';
import { sampleCopy } from '../tests/samples.ts';

/*
 * What whoever gets a link sees: a tile of every kind, to look at and to save and never to
 * change; and that a copy a stranger wrote can do nothing. Copies are sent the way Tiles sends
 * them (src/lib/share/service.ts).
 */

const BASE = 'http://localhost:5211';
const KINDS: Kind[] = ['document', 'sheet', 'board', 'slides', 'dashboard', 'page'];

/** What axe finds. `grid`: the sheet engine keeps its entry field inside the grid itself, where
 *  axe expects only rows; it is the cell that has the focus, and says so by its name. */
const findings = async (page: Page, { grid = false } = {}) => {
	// What still fades in is paler than it will be.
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
			.disableRules(grid ? ['aria-required-children'] : [])
			.analyze()
	).violations.flatMap((v) => v.nodes.map((node) => `${v.id}: ${node.target.join(' ')}`));
};

/** Something of each kind's content that shows once the copy is on the screen. */
const inPage = (page: Page) => page.frameLocator('main iframe');
const shows: Record<string, (page: Page) => ReturnType<Page['locator']>> = {
	page: (page) => inPage(page).getByText('Write the cards'),
	document: (page) => page.getByRole('heading', { name: 'What changes' }),
	sheet: (page) => page.getByRole('gridcell', { name: 'Walnut' }),
	board: (page) => page.locator('.kd-root').getByText('Order pears').first(),
	slides: (page) => page.getByRole('listitem', { name: 'Slide 1: Autumn at the counter' }),
	dashboard: (page) => page.getByRole('article', { name: 'Sold per week' })
};

/** What a shared page says before it starts, and the key that starts it. */
const notice = (page: Page) =>
	page.getByRole('dialog', { name: 'Someone made this page, perhaps with AI' });
/** A shared page starts only once its visitor says they understand what it is. */
async function understand(page: Page) {
	await expect(notice(page)).toContainText('Do not enter a password');
	await notice(page).getByRole('button', { name: 'I understand' }).click();
	await expect(notice(page)).toBeHidden();
}

/** The kinds whose sample holds a picture, and whether it arrived. */
const pictured: Kind[] = ['document', 'slides', 'board'];
const loaded = (page: Page) =>
	page
		.locator('main img')
		.last()
		.evaluate(async (img: HTMLImageElement) => {
			await img.decode().catch(() => undefined);
			return img.naturalWidth > 0;
		});

const ways: Record<string, string[]> = {
	document: ['Print or save as PDF', 'Markdown'],
	sheet: ['CSV, values only', 'File for Tiles'],
	board: ['Picture', 'File for Tiles'],
	slides: ['Print or save as PDF', 'Slides as Markdown'],
	dashboard: [],
	page: ['HTML only', 'File for Tiles']
};

test.beforeEach(({ page }) => {
	page.on('pageerror', (error) => {
		throw error;
	});
});

for (const kind of KINDS) {
	test(`a ${kind} opens for whoever has the link, on a desk and on a phone`, async ({
		page,
		browser
	}) => {
		const copy = sampleCopy(kind);
		const { url } = await sendCopy(BASE, copy);
		const refused: string[] = [];
		page.on('console', (message) => {
			// `webrtc` is in a page's policy for the browsers that will know it; none does yet.
			if (message.type() !== 'error' || message.text().includes("directive 'webrtc'")) return;
			refused.push(message.text());
		});
		await page.goto(url);
		await expect(page).toHaveTitle(copy.title);
		await expect(page.getByRole('heading', { level: 1, name: copy.title })).toBeVisible();
		if (kind === 'page') {
			// What it is comes first, and is itself checked.
			await expect(notice(page)).toBeVisible();
			expect(await findings(page), 'the notice, on a desk').toEqual([]);
			await understand(page);
		}
		await expect(shows[kind](page)).toBeVisible();
		await expect(page.getByText(/ as of .*\. Deleted on /)).toBeVisible();
		if (pictured.includes(kind)) expect(await loaded(page), 'its picture').toBe(true);
		expect(await findings(page, { grid: kind === 'sheet' }), 'on a desk').toEqual([]);

		// The ways to save it: a menu, or the key itself where there is only one.
		const key = page.getByRole('button', { name: 'Download' });
		if (ways[kind].length > 0) {
			await key.click();
			await expect(page.getByRole('menuitem')).toHaveText(ways[kind]);
			await page.keyboard.press('Escape');
		}
		// Nothing was refused by the page's own policy, and the service itself keeps nothing in this
		// browser (on Cloudflare its bot check sets a cookie).
		expect(refused).toEqual([]);
		expect(await page.context().cookies()).toEqual([]);

		await onPhone(browser, async (phone) => {
			await phone.goto(url);
			if (kind === 'page') {
				await expect(notice(phone)).toBeVisible();
				expect(await findings(phone), 'the notice, on a phone, in the dark').toEqual([]);
				await understand(phone);
			}
			await expect(shows[kind](phone)).toBeVisible();
			expect(
				await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth),
				'no scrolling sideways'
			).toBeLessThanOrEqual(0);
			expect(await findings(phone, { grid: kind === 'sheet' }), 'on a phone, in the dark').toEqual(
				[]
			);
		});
	});
}

async function onPhone(browser: Browser, look: (page: Page) => Promise<void>) {
	const context = await browser.newContext({
		viewport: { width: 375, height: 720 },
		hasTouch: true,
		isMobile: true,
		colorScheme: 'dark',
		locale: 'en-US'
	});
	await look(await context.newPage());
	await context.close();
}

test('a board is looked at, not changed', async ({ page }) => {
	const { url } = await sendCopy(BASE, sampleCopy('board'));
	await page.goto(url);
	await expect(shows.board(page)).toBeVisible();
	const surface = page.locator('.kd-surface');
	const box = (await surface.boundingBox())!;
	// The shapes in the page's own places: what moves with the view does not count.
	const drawn = () =>
		page.evaluate(() =>
			[...document.querySelectorAll('.kd-surface [data-shape], .kd-surface [data-id]')].map(
				(el) => `${el.getAttribute('data-shape') ?? el.getAttribute('data-id')} ${el.textContent}`
			)
		);
	const words = () => surface.innerText();
	const before = { drawn: await drawn(), words: await words() };
	expect(before.words).toContain('Order pears');
	const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

	// Every way there is to change a board: the tools' letters, a drag, a double click, typing.
	for (const letter of ['r', 'o', 'p', 'd', 't', 'n', 'l', 'a', 'f', 'e', 'v']) {
		await page.mouse.click(middle.x, middle.y);
		await page.keyboard.press(letter);
		await page.mouse.move(middle.x, middle.y);
		await page.mouse.down();
		await page.mouse.move(middle.x + 60, middle.y + 40, { steps: 4 });
		await page.mouse.up();
	}
	await page.mouse.dblclick(middle.x, middle.y);
	await page.keyboard.type('written');
	await page.keyboard.press('Control+a');
	await page.keyboard.press('Delete');
	await page.keyboard.press('Control+d');
	await page.keyboard.press('Escape');
	await page.evaluate(() => {
		const data = new DataTransfer();
		data.setData('text/plain', 'pasted');
		document.activeElement?.dispatchEvent(
			new ClipboardEvent('paste', { clipboardData: data, bubbles: true })
		);
	});
	await page.getByRole('button', { name: 'Show everything' }).click();
	await expect(page.locator('.kd-root').getByText('written')).toHaveCount(0);
	expect({ drawn: await drawn(), words: await words() }).toEqual(before);

	// Looking around works: the hand moves the view, the keys zoom.
	const at = async () => (await shows.board(page).boundingBox())!.x;
	const left = await at();
	await page.mouse.move(middle.x, middle.y);
	await page.mouse.down();
	await page.mouse.move(middle.x + 120, middle.y, { steps: 6 });
	await page.mouse.up();
	await expect.poll(at).toBeGreaterThan(left + 60);
});

/** Saves the copy one way and answers the file. */
async function save(page: Page, way: string) {
	await page.getByRole('button', { name: 'Download' }).click();
	const download = page.waitForEvent('download');
	await page.getByRole('menuitem', { name: way }).click();
	const file = await download;
	// The menu has closed and given the focus back to its key.
	await expect(page.getByRole('menu')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Download' })).toBeFocused();
	return { name: file.suggestedFilename(), bytes: readFileSync((await file.path())!) };
}

test('a sheet is read and copied from, not changed', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const { url } = await sendCopy(BASE, sampleCopy('sheet'));
	await page.goto(url);
	await expect(shows.sheet(page)).toBeVisible();
	const held = async () => (await save(page, 'CSV, values only')).bytes.toString();
	const before = await held();
	expect(before).toContain('Walnut');
	const cell = (name: string) => page.getByRole('gridcell', { name, exact: true });
	const press = async (name: string, times = 1) => {
		const box = (await cell(name).boundingBox())!;
		await page.mouse.click(box.x + 20, box.y + box.height / 2, { clickCount: times });
	};
	await press('Walnut');
	for (const key of ['x', 'Enter', 'F2', 'Delete', 'Backspace', 'Control+b', 'Control+z', ' ']) {
		await press('Walnut');
		await page.keyboard.press(key);
		await page.keyboard.type('changed');
		await page.keyboard.press('Enter');
	}
	await press('Walnut', 2);
	await page.keyboard.type('changed');
	await page.keyboard.press('Escape');
	await page.evaluate(() => navigator.clipboard.writeText('pasted'));
	await press('Walnut');
	await page.keyboard.press('Control+v');
	expect(await held()).toBe(before);

	// What it shows can be taken along.
	await page.locator('.ks-root').evaluate((el) => el.scrollTo(0, 0));
	await press('Walnut');
	await page.keyboard.press('Control+c');
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Walnut');
	await press('Plum');
	await page.keyboard.press('Control+x');
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Plum');
	expect(await page.locator('.ks-entry').inputValue()).toBe('');
	expect(await held()).toBe(before);
});

test('each way to save a copy gives a file that holds it', async ({ page }) => {
	const open = async (kind: Kind) => {
		const copy = sampleCopy(kind);
		await page.goto((await sendCopy(BASE, copy)).url);
		if (kind === 'page') await understand(page);
		await expect(shows[kind](page)).toBeVisible();
		return copy;
	};
	const document = await open('document');
	const markdown = await save(page, 'Markdown');
	expect(markdown.name).toBe('Autumn menu.md');
	expect(markdown.bytes.toString()).toBe(document.file);

	const sheet = await open('sheet');
	const csv = await save(page, 'CSV, values only');
	expect(csv.name).toBe('Pies sold.csv');
	expect(csv.bytes.toString()).toContain('Total,,584,3615.7');
	const own = await save(page, 'File for Tiles');
	expect(own.name).toBe('Pies sold.sheet.json');
	expect(own.bytes.toString()).toBe(sheet.file);

	await open('board');
	const picture = await save(page, 'Picture');
	expect(picture.name).toBe('Pear week.png');
	expect(picture.bytes.subarray(1, 4).toString()).toBe('PNG');
	expect(picture.bytes.length).toBeGreaterThan(5000);

	// Printing is the browser's: here the page is asked what it would put on paper.
	await page.addInitScript(() => {
		window.print = () => {
			document.body.dataset.printed = String(document.querySelectorAll('.print-page').length);
		};
	});
	await open('slides');
	await page.getByRole('button', { name: 'Download' }).click();
	await page.getByRole('menuitem', { name: 'Print or save as PDF' }).click();
	await expect(page.locator('body')).toHaveAttribute('data-printed', '5');
	await open('dashboard');
	await page.getByRole('button', { name: 'Download' }).click();
	await expect(page.locator('body')).toHaveAttribute('data-printed', '0');
});

test('a dashboard’s numbers can be read as a table, and what could not be read says so', async ({
	page
}) => {
	await page.goto((await sendCopy(BASE, sampleCopy('dashboard'))).url);
	const card = page.getByRole('article', { name: 'Sold per week' });
	await card.getByRole('button', { name: 'Show as table: Sold per week' }).click();
	await expect(card.getByRole('cell', { name: '71' })).toBeVisible();
	await card.getByRole('button', { name: 'Show as chart: Sold per week' }).click();
	await expect(card.getByRole('cell', { name: '71' })).toHaveCount(0);
	await expect(page.getByRole('article', { name: 'Returned tins' })).toContainText(
		'These numbers couldn’t be read when the copy was made.'
	);
	await expect(page.getByRole('article', { name: 'Every week' })).toContainText(
		'The last 4 of 16 rows.'
	);
});

test('the same link shows what was sent last; ended, it opens for nobody', async ({ page }) => {
	const link = await sendCopy(BASE, sampleCopy('document'));
	await page.goto(link.url);
	await expect(page.getByRole('heading', { name: 'What changes' })).toBeVisible();
	const newer = await sendCopy(
		BASE,
		{ kind: 'document', title: 'Winter menu', file: '# Winter menu\n\nFour pies.' },
		link
	);
	expect(newer.url).toBe(link.url);
	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Winter menu' })).toBeVisible();
	await expect(page.getByText('Four pies.')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'What changes' })).toHaveCount(0);

	await endCopy(BASE, link);
	expect((await page.goto(link.url))!.status()).toBe(404);
	await expect(page.getByText('There is nothing behind this link')).toBeVisible();
	expect(await findings(page), 'a link that leads nowhere').toEqual([]);
	// Ended twice is ended; a new copy does not bring the link back.
	await endCopy(BASE, link);
	await expect(sendCopy(BASE, sampleCopy('document'), link)).rejects.toMatchObject({
		code: 'share_gone'
	});
});

test('a copy that does not arrive says so and can be asked for again', async ({ page }) => {
	const { url } = await sendCopy(BASE, sampleCopy('slides'));
	await page.route('**/file', (route) => route.abort(), { times: 1 });
	await page.goto(url);
	await expect(page.getByRole('alert')).toContainText('The page didn’t load');
	expect(await findings(page)).toEqual([]);
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(shows.slides(page)).toBeVisible();
});

test('used enough for a day, the page says so and offers nothing that would not work', async ({
	page
}) => {
	const { url } = await sendCopy(BASE, sampleCopy('sheet'));
	await page.route('**/file', (route) =>
		route.fulfill({ status: 503, json: { code: 'day_used_up', detail: 'x' } })
	);
	await page.goto(url);
	await expect(page.getByRole('alert')).toContainText('Try again tomorrow.');
	await expect(page.getByRole('button', { name: 'Download' })).toHaveCount(0);
	expect(await findings(page)).toEqual([]);
});

test('a page works in its visitor’s window, says what it is, and keeps nothing', async ({
	page
}) => {
	const { url } = await sendCopy(BASE, sampleCopy('page'));
	await page.goto(url);
	// First what it is, in a dialog. Until the visitor says they understand, nothing of the page
	// is there: no frame, so no script of it has run.
	await expect(notice(page)).toContainText('Nobody has checked it.');
	await expect(notice(page)).toContainText('Do not enter a password');
	await expect(notice(page).getByRole('button', { name: 'I understand' })).toBeFocused();
	await expect(page.locator('iframe')).toHaveCount(0);
	// Escape is not a yes: the same words stand where the page would, with the same key.
	await page.keyboard.press('Escape');
	await expect(notice(page)).toBeHidden();
	const rest = page.getByRole('note');
	await expect(rest).toContainText('Do not enter a password');
	await expect(page.locator('iframe')).toHaveCount(0);
	await rest.getByRole('button', { name: 'I understand' }).click();
	await expect(rest).toHaveCount(0);
	// It holds what it held, and a visitor can try it.
	const inside = inPage(page);
	await expect(inside.getByRole('checkbox', { name: 'Order pears' })).toBeChecked();
	await inside.getByRole('textbox', { name: 'What else?' }).fill('Feed the cat');
	await inside.getByRole('button', { name: 'Add' }).click();
	await expect(inside.getByText('Feed the cat')).toBeVisible();
	await expect(inside.getByText('Guest')).toBeVisible();
	await inside.getByRole('button', { name: 'Remove: Write the cards' }).click();
	await expect(inside.getByText('Write the cards')).toHaveCount(0);
	// The app's looks, light and dark, without starting anew.
	const ground = () =>
		inside.locator('html').evaluate((html) => getComputedStyle(html).backgroundColor);
	const light = await ground();
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect.poll(ground).not.toBe(light);
	await expect(inside.getByText('Feed the cat')).toBeVisible();
	// Opened again it is asked again, and it is the copy: what was entered went with the window.
	await page.reload();
	await expect(page.locator('iframe')).toHaveCount(0);
	await understand(page);
	await expect(inside.getByText('Write the cards')).toBeVisible();
	await expect(inside.getByText('Feed the cat')).toHaveCount(0);
	const pageFile = await save(page, 'HTML only');
	expect(pageFile.name).toBe('Before we open.html');
});

test('a page a stranger wrote reaches no server, no other page and no one around it', async ({
	page,
	context
}) => {
	const arrived: string[] = [];
	const home = http.createServer((req, res) => {
		arrived.push(req.url ?? '');
		res.writeHead(200, { 'access-control-allow-origin': '*' }).end('<h1>Elsewhere</h1>');
	});
	await new Promise<void>((ready) => home.listen(0, '127.0.0.1', ready));
	const at = `http://127.0.0.1:${(home.address() as { port: number }).port}`;
	const share = async (title: string, html: string) =>
		(
			await sendCopy(BASE, {
				kind: 'page',
				title,
				file: JSON.stringify({ format: 'tiles-page', title, version: 1, html, data: {} })
			})
		).url;
	const inside = inPage(page);

	// What a page's script can ask for where it stands.
	const url = await share(
		'Sign in',
		`<h1>Sign in</h1><p id="said"></p>
<link rel="prefetch" href="${at}/prefetch"><link rel="stylesheet" href="${at}/style">
<img src="${at}/img"><style>@import url(${at}/import); p { background: url(${at}/background) }</style>
<script>
	const said = [];
	const tell = (name, value) => { said.push(name + ': ' + value); document.getElementById('said').textContent = said.join(' | '); };
	const attempt = (name, f) => { try { const r = f(); if (r && r.then) r.then(() => tell(name, 'WENT'), () => tell(name, 'refused')); else tell(name, r ? 'GOT ' + r : 'nothing'); } catch (e) { tell(name, 'refused'); } };
	attempt('cookie', () => document.cookie);
	attempt('storage', () => localStorage.length + 1);
	attempt('around', () => parent.document.title);
	attempt('popup', () => open('${at}/popup'));
	attempt('fetch', () => fetch('${at}/fetch?secret'));
	attempt('own site', () => fetch('/how'));
	attempt('beacon', () => { navigator.sendBeacon('${at}/beacon', 'secret'); });
	attempt('worker', () => { new Worker(URL.createObjectURL(new Blob(['fetch("${at}/worker")']))); });
	attempt('eval', () => eval('1 + 1'));
	new Image().src = '${at}/image-js?secret';
	try { new WebSocket('${at.replace('http', 'ws')}/socket'); } catch {}
	const script = document.createElement('script'); script.src = '${at}/script'; document.head.append(script);
	const child = document.createElement('iframe'); document.body.append(child);
	attempt('child', () => child.contentWindow.fetch('${at}/child?secret'));
	parent.postMessage({ bridge: 'tiles-page', id: 1, op: 'set', collection: '__proto__', key: 'x', value: 1 }, '*');
	parent.postMessage({ tiles: 'document', html: 'x' }, '*');
	tell('end', '');
</script>`
	);
	const pages = context.pages().length;
	await page.goto(url);
	// Before the visitor says they understand, none of it has run or asked for anything.
	await expect(notice(page)).toBeVisible();
	await page.waitForTimeout(500);
	expect(arrived).toEqual([]);
	await understand(page);
	await expect(inside.locator('#said')).toContainText('end');
	await page.waitForTimeout(1500);
	const said = await inside.locator('#said').innerText();
	expect(said).not.toContain('GOT');
	expect(said).not.toContain('WENT');
	expect(arrived).toEqual([]);
	// Starting over is no way out either.
	await inside.locator('body').evaluate(() => location.reload());
	await expect(inside.locator('#said')).toContainText('end');

	// Every way to go somewhere, one at a time: nothing arrives, and the visitor stays where they are.
	const ways = {
		location: `<script>location = '${at}/location?secret'</script>`,
		'a link': `<a id="a" href="${at}/link?secret">x</a><script>document.getElementById('a').click()</script>`,
		'a link in a new window': `<a id="a" target="_blank" href="${at}/blank?secret">x</a><script>document.getElementById('a').click()</script>`,
		'the whole window': `<a id="a" target="_top" href="${at}/top?secret">x</a><script>document.getElementById('a').click(); try { top.location = '${at}/top-js' } catch {}</script>`,
		'a form': `<form id="f" method="post" action="${at}/form"><input name="password" value="secret"></form><script>document.getElementById('f').submit()</script>`,
		'a refresh': `<meta http-equiv="refresh" content="0;url=${at}/refresh?secret">`,
		'a frame in it': `<iframe src="${at}/inner?secret"></iframe>`,
		'a child’s location': `<script>const c = document.createElement('iframe'); document.body.append(c); c.contentWindow.location = '${at}/child-location?secret'</script>`,
		'an object': `<object data="${at}/object?secret"></object><embed src="${at}/embed?secret">`,
		'a download': `<a id="a" download href="${at}/download?secret">x</a><script>document.getElementById('a').click()</script>`
	};
	for (const [way, html] of Object.entries(ways)) {
		const address = await share(way, `<h1>Here</h1>${html}`);
		await page.goto(address);
		await understand(page);
		await page.waitForTimeout(1000);
		expect(arrived, way).toEqual([]);
		expect(page.url(), way).toBe(address);
		expect(context.pages().length, way).toBe(pages);
		// The visitor is still on the tile's own page, with its name above the frame.
		await expect(page.getByRole('heading', { level: 1, name: way }), way).toBeVisible();
	}
	// Where the browser stopped the page itself, the tile says so and shows it again.
	await page.goto(await share('link', `<h1>Here</h1><a href="${at}/pressed">Next</a>`));
	await understand(page);
	await inside.getByRole('link', { name: 'Next' }).click();
	await expect(page.getByText('This page tried to open another address')).toBeVisible();
	await page.getByRole('button', { name: 'Show the page again' }).click();
	await expect(inside.getByRole('heading', { name: 'Here' })).toBeVisible();
	expect(arrived).toEqual([]);
	home.close();
});

test('the frame shared pages run in shows nothing anybody else gives it', async ({
	page,
	request
}) => {
	// Opened by itself there is nothing: no page of one's own under this site's address.
	expect((await page.goto('/frame'))!.status()).toBe(404);
	// Without a browser's word for it, it is the empty frame, and it says who may hold it.
	const answer = await request.get('/frame');
	const policy = answer.headers()['content-security-policy'];
	expect(policy).toContain("frame-ancestors 'self'");
	expect(policy).toContain('sandbox allow-scripts allow-forms');
	expect(policy).toContain("default-src 'none'");
	expect(answer.headers()['cache-control']).toContain('no-transform');
	// What a device offers a page, by name: the site's own shorter list does not replace it.
	expect(answer.headers()['permissions-policy']).toContain('usb=()');
	// Another site that frames it, and sends it a page of its own, gets nothing shown.
	const other = http.createServer((_, res) =>
		res
			.writeHead(200, { 'content-type': 'text/html' })
			.end(
				`<iframe src="${BASE}/frame"></iframe><script>const f = document.querySelector('iframe'); setInterval(() => f.contentWindow.postMessage({ tiles: 'document', html: '<h1>MINE</h1>' }, '*'), 50)</script>`
			)
	);
	await new Promise<void>((ready) => other.listen(0, '127.0.0.1', ready));
	await page.goto(`http://127.0.0.1:${(other.address() as { port: number }).port}/`);
	await page.waitForTimeout(1000);
	for (const frame of page.frames().filter((frame) => frame !== page.mainFrame())) {
		expect(await frame.content().catch(() => '')).not.toContain('MINE');
	}
	other.close();
});

test('a copy a stranger wrote runs nothing and calls nobody', async ({ page }) => {
	// Writes down every request that arrives.
	const arrived: string[] = [];
	const home = http.createServer((req, res) => {
		arrived.push(req.url ?? '');
		res.writeHead(200, { 'access-control-allow-origin': '*' }).end();
	});
	await new Promise<void>((ready) => home.listen(0, '127.0.0.1', ready));
	const at = `http://127.0.0.1:${(home.address() as { port: number }).port}`;
	const script = `console.log('RAN');fetch('${at}/fetch');new Image().src='${at}/image-js'`;
	const html = `<h1>A page</h1><script>${script}</script><img src="${at}/image" onerror="${script}"><iframe src="${at}/frame"></iframe><link rel="stylesheet" href="${at}/style">`;

	// The alarm works: the same markup on a page without this one's policy runs, and calls home.
	const bare = await page.context().newPage();
	await bare.setContent(html);
	await expect.poll(() => arrived.length).toBeGreaterThan(1);
	await bare.close();
	await page.waitForTimeout(300);
	arrived.length = 0;

	const said: string[] = [];
	page.on('console', (message) => said.push(message.text()));
	page.on('dialog', async (dialog) => {
		said.push(`RAN ${dialog.message()}`);
		await dialog.dismiss();
	});
	const js = `javascript:${encodeURIComponent(script)}`;
	const drawing = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 9 9" onload="${script.replaceAll('"', '&quot;')}"><style>@import url(${at}/svg-css)</style><script>${script}</script><image href="${at}/svg" width="9" height="9"/><foreignObject><img xmlns="http://www.w3.org/1999/xhtml" src="${at}/svg-html"/></foreignObject></svg>`;
	const drawn = `data:image/svg+xml;base64,${Buffer.from(drawing).toString('base64')}`;
	const copies: CopyToSend[] = [
		{ kind: 'document', title: 'x', file: `![a](${drawn})\n\n![b][p]\n\n[p]: ${drawn}` },
		{ kind: 'slides', title: 'x', file: `# x\n\n![a](${drawn})` },
		{
			kind: 'board',
			title: 'x',
			file: JSON.stringify({
				version: 1,
				records: [
					{ id: 'asset:1', type: 'asset', name: html, mime: 'text/html', w: 9, h: 9, src: drawn },
					{
						id: 's1',
						type: 'shape',
						kind: 'image',
						parentId: 'page:main',
						index: 'a1',
						x: 0,
						y: 0,
						props: { assetId: 'asset:1', w: 90, h: 90 }
					}
				]
			})
		},
		{
			kind: 'document',
			title: `"><script>${script}</script>`,
			file: `${html}\n\n[press me](${js}) ![x](${at}/md) <a href="${js}">and me</a>\n\n![y](data:text/html,${encodeURIComponent(html)})`
		},
		{
			kind: 'slides',
			title: 'x',
			file: `# [press me](${js})\n\n${html}\n\n![x](${at}/slide)\n\n<!-- data {"as":"table","rows":[["<img src=${at}/cell onerror=alert(1)>"],["a"]]} -->`
		},
		{
			kind: 'dashboard',
			title: 'x',
			file: JSON.stringify({
				format: 'tiles-dashboard-copy',
				version: 1,
				cards: [
					{ kind: 'text', title: html.slice(0, 120), width: 1, text: html },
					{ kind: 'table', title: 'x', width: 1, rows: [[html], [html]] },
					{
						kind: 'bar',
						title: 'x',
						width: 1,
						rows: [
							['a', html],
							[html, 1]
						]
					}
				]
			})
		},
		{
			kind: 'board',
			title: 'x',
			file: JSON.stringify({
				version: 1,
				records: [
					{
						id: 's1',
						type: 'shape',
						kind: 'note',
						parentId: 'page:main',
						index: 'a1',
						x: 0,
						y: 0,
						props: { w: 200, h: 200, text: html, src: `${at}/note`, url: js }
					}
				]
			})
		}
	];
	for (const copy of copies) {
		const { url, token } = await sendCopy(BASE, copy);
		await page.goto(url);
		await page.waitForTimeout(500);
		for (const name of ['press me', 'and me']) {
			const link = page.getByRole('link', { name });
			for (const one of await link.all()) await one.click({ force: true, noWaitAfter: true });
		}
		await page.waitForTimeout(300);
		for (const other of page.context().pages()) if (other !== page) await other.close();
		// The file by itself is words: no page, no script.
		const file = await page.goto(`${BASE}/${token}/file`);
		expect(file!.headers()['content-type']).toBe('text/plain; charset=utf-8');
		expect(file!.headers()['content-security-policy']).toContain('sandbox');
		await page.waitForTimeout(200);
	}
	expect(said.filter((line) => line.includes('RAN'))).toEqual([]);
	expect(arrived).toEqual([]);
	home.close();
});

test('only a tile is taken, and every refusal has its code', async ({ request }) => {
	const send = async (body: unknown) => {
		const response = await request.post('/api/tiles', { data: body as object });
		return `${response.status()} ${((await response.json()) as { code: string }).code}`;
	};
	const doc = { kind: 'document', title: 'x', file: 'x' };
	expect(await send({ ...doc, kind: 'page', file: '<h1>x</h1>' })).toBe('400 tile_invalid');
	expect(await send({ ...doc, kind: 'video' })).toBe('400 kind_unknown');
	expect(await send({ ...doc, kind: 'constructor' })).toBe('400 kind_unknown');
	expect(await send({ ...doc, kind: 'sheet', file: '{"any":"json"}' })).toBe('400 tile_invalid');
	expect(await send({ ...doc, kind: 'board', file: 'GIF89a' })).toBe('400 tile_invalid');
	expect(await send({ ...doc, kind: 'dashboard', file: '{}' })).toBe('400 tile_invalid');
	expect(await send({ ...doc, file: '' })).toBe('400 tile_invalid');
	// A picture is a picture, in the file: never an address, never something that only says so.
	expect(await send({ ...doc, file: '![x](data:image/png;base64,PGh0bWw+)' })).toBe(
		'400 tile_invalid'
	);
	const asset = { id: 'a', type: 'asset', src: 'https://example.com/a.png' };
	expect(
		await send({
			...doc,
			kind: 'board',
			file: JSON.stringify({ version: 1, records: [asset] })
		})
	).toBe('400 tile_invalid');
	expect(await send({ ...doc, title: 7 })).toBe('400 tile_invalid');
	expect(await send([])).toBe('400 tile_invalid');
	expect(await send({ ...doc, file: 'word '.repeat(1_000_001) })).toBe('413 tile_too_large');
	const { token } = await sendCopy(BASE, sampleCopy('sheet'));
	const put = await request.put(`/api/tiles/${token}`, {
		data: doc,
		headers: { Authorization: 'Bearer guessed' }
	});
	expect(`${put.status()} ${(await put.json()).code}`).toBe('403 key_invalid');
	const end = await request.delete(`/api/tiles/${token}`, {
		headers: { 'Content-Type': 'application/json' }
	});
	expect(`${end.status()} ${(await end.json()).code}`).toBe('403 key_invalid');
});

test('search engines are told to stay out of a shared tile, nothing keeps a copy, no site frames it', async ({
	request
}) => {
	const { url } = await sendCopy(BASE, sampleCopy('document'));
	for (const address of [url, `${url}/file`, `${url}/file?download`, `${url.slice(0, -1)}x`]) {
		const headers = (await request.get(address)).headers();
		expect(headers['x-robots-tag'], address).toContain('noindex');
		expect(headers['cache-control'], address).toBe('private, no-store');
		expect(headers['referrer-policy'], address).toBe('no-referrer');
	}
	expect((await request.get(url)).headers()['content-security-policy']).toContain(
		"frame-ancestors 'none'"
	);
	expect((await request.get('/')).headers()['x-robots-tag']).toBeUndefined();
});

test('a tile can be reported', async ({ page }) => {
	await page.goto((await sendCopy(BASE, sampleCopy('document'))).url);
	await page.getByRole('button', { name: 'Report' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	expect(await findings(page), 'a report').toEqual([]);
	await dialog.getByLabel('What is wrong with it').selectOption('rights');
	await dialog.getByLabel('What we should know (optional)').fill('My recipe.');
	await dialog.getByRole('button', { name: 'Report' }).click();
	await expect(dialog.getByRole('heading', { name: 'Thank you' })).toBeVisible();
	await dialog.getByRole('button', { name: 'Close' }).last().click();
	await expect(dialog).toBeHidden();
});

test('the service’s own pages say what they are', async ({ page }) => {
	for (const path of ['/', '/how']) {
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		expect(await findings(page), path).toEqual([]);
	}
});

test('the privacy page is linked in the reader’s language', async ({ browser }) => {
	for (const [locale, name, href] of [
		['en-US', 'Privacy', 'https://klementine.net/privacy'],
		['de-DE', 'Datenschutz', 'https://klementine.net/de/privacy']
	]) {
		const context = await browser.newContext({ locale });
		const page = await context.newPage();
		await page.goto('/how');
		await expect(page.getByRole('link', { name })).toHaveAttribute('href', href);
		await context.close();
	}
});
