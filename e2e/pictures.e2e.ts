import { deflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
	chooseFile,
	content,
	deleteForGood,
	failOnPageErrors,
	home,
	name,
	saved,
	slideBox,
	startDocument,
	startTile,
	trashFromPage,
	writeSlide
} from './_lib';

/*
 * Pictures in a document, on a slide and on a board: every way in (the key, the menu, a paste, a
 * drop), that they are there after a reload and for someone else, taken out and put back, and
 * carried along in a file. The shared copy is in sharing.e2e.ts.
 */

failOnPageErrors();

/** A PNG of one colour, as large as asked for: a real file, made here. */
function png(width: number, height: number, [r, g, b] = [47, 107, 216]) {
	const crc = (data: Buffer) => {
		let c = ~0;
		for (const byte of data) {
			c ^= byte;
			for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
		}
		return ~c >>> 0;
	};
	const chunk = (type: string, data: Buffer) => {
		const body = Buffer.concat([Buffer.from(type), data]);
		const out = Buffer.alloc(body.length + 8);
		out.writeUInt32BE(data.length, 0);
		body.copy(out, 4);
		out.writeUInt32BE(crc(body), body.length + 4);
		return out;
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head.set([8, 2, 0, 0, 0], 8);
	const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([r, g, b]))]);
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', head),
		chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
		chunk('IEND', Buffer.alloc(0))
	]);
}
const photo = { name: 'counter.png', mimeType: 'image/png', buffer: png(2400, 1200) };
const small = { name: 'tin.png', mimeType: 'image/png', buffer: png(300, 200, [190, 60, 60]) };

/** Pastes or drops files where `target` is. */
const give = (page: Page, target: string, how: 'paste' | 'drop', files: (typeof photo)[]) =>
	page.locator(target).evaluate(
		(el, { how, files }) => {
			const data = new DataTransfer();
			for (const { name, mimeType, base64 } of files) {
				const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
				data.items.add(new File([bytes], name, { type: mimeType }));
			}
			const { left, top, width, height } = el.getBoundingClientRect();
			const at = { clientX: left + width / 2, clientY: top + Math.min(height - 4, 60) };
			const options = { bubbles: true, cancelable: true };
			el.dispatchEvent(
				how === 'paste'
					? new ClipboardEvent('paste', { ...options, clipboardData: data })
					: new DragEvent('drop', { ...options, ...at, dataTransfer: data })
			);
		},
		{ how, files: files.map((f) => ({ ...f, base64: f.buffer.toString('base64') })) }
	);

/** Chooses files in the system's chooser that `open` brings up. */
async function choose(page: Page, open: () => Promise<void>, files: (typeof photo)[]) {
	const chooser = page.waitForEvent('filechooser');
	await open();
	await (await chooser).setFiles(files);
}

const findings = async (page: Page, include: string) =>
	(
		await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
			.include(include)
			.analyze()
	).violations.flatMap((v) => v.nodes.map((node) => `${v.id}: ${node.target.join(' ')}`));

/** Each picture's natural size, once all of them have arrived. */
const sizes = async (page: Page, selector: string, count: number) => {
	await expect(page.locator(selector)).toHaveCount(count);
	return page.locator(selector).evaluateAll((all) =>
		Promise.all(
			(all as HTMLImageElement[]).map(async (img) => {
				await img.decode().catch(() => undefined);
				return `${img.naturalWidth}x${img.naturalHeight}`;
			})
		)
	);
};

test('a document takes pictures by its key, its menu, a paste and a drop, with captions', async ({
	page,
	browser
}) => {
	test.setTimeout(120_000);
	const title = name('Pictured menu');
	await startDocument(page, title);
	const paper = page.locator('[data-slot="editor-textbox"]');
	const pictures = '[data-slot="editor-textbox"] figure.picture:not([data-waiting]) img';
	await content.document.write(page, 'Six pies');
	await page.keyboard.press('Enter');
	await saved(page);

	// The key in the head; a large one is made as large as a screen needs.
	await choose(page, () => page.getByRole('button', { name: 'Add picture' }).click(), [photo]);
	expect(await sizes(page, pictures, 1)).toEqual(['2000x1000']);
	// Its caption is written under it; Enter goes on below.
	await page.locator('figure.picture figcaption').click();
	await page.keyboard.type('The counter');
	await page.keyboard.press('Enter');
	await page.keyboard.type('Then the tins: /pict');
	await page.keyboard.press('Control+a');
	await page.keyboard.press('ArrowRight');
	await expect(paper).toContainText('Then the tins');
	for (let i = 0; i < 'Then the tins: /pict'.length; i++) await page.keyboard.press('Backspace');

	// The menu behind „/“.
	await page.keyboard.type('/pict');
	await choose(page, () => page.keyboard.press('Enter'), [small]);
	expect(await sizes(page, pictures, 2)).toEqual(['2000x1000', '300x200']);
	await expect(paper).not.toContainText('/pict');
	// A paste, and two dropped at once.
	await give(page, '[data-slot="editor-textbox"]', 'paste', [small]);
	expect((await sizes(page, pictures, 3)).length).toBe(3);
	await give(page, '[data-slot="editor-textbox"]', 'drop', [small, photo]);
	expect((await sizes(page, pictures, 5)).length).toBe(5);
	expect(await findings(page, '[data-slot="editor"]')).toEqual([]);
	await saved(page);

	// There after a reload, and for someone else who has it open; the caption is what is read out.
	await page.reload();
	await sizes(page, pictures, 5);
	await expect(page.getByRole('img', { name: 'The counter' })).toBeVisible();
	const other = await (await browser.newContext({ locale: 'en-US' })).newPage();
	await other.goto(page.url());
	await sizes(other, pictures, 5);

	// Taken out by its own key, and back with undo; the other screen follows.
	const first = page.locator('figure.picture').first();
	await first.hover();
	await first.getByRole('button', { name: 'Remove picture' }).click();
	await sizes(page, pictures, 4);
	await sizes(other, pictures, 4);
	await page.keyboard.press('Control+z');
	await sizes(page, pictures, 5);
	await expect(page.getByRole('img', { name: 'The counter' })).toBeVisible();
	await sizes(other, pictures, 5);
	await other.close();
	// An empty caption and Backspace take it out as well.
	await page.locator('figure.picture figcaption').nth(1).click();
	// The browser tells the editor of a click a moment later; no hand is faster than that.
	await page.waitForTimeout(100);
	await page.keyboard.press('Backspace');
	await sizes(page, pictures, 4);
	await saved(page);

	// The file holds them; opened, it is the same document with pictures of its own.
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download' }).click();
	const file = readFileSync((await (await download).path())!, 'utf8');
	expect(file).toMatch(/!\[The counter\]\[picture-\d\]/);
	expect(file).toContain('\n[picture-1]: data:image/');
	expect(file).not.toContain('picture:');
	const address = await page.locator(pictures).first().getAttribute('src');
	await trashFromPage(page, title);
	await deleteForGood(page, title);

	await home(page);
	const again = name('Pictured again');
	await chooseFile(
		page,
		() => page.getByRole('region', { name: 'New' }).getByRole('button', { name: 'Import' }).click(),
		{ name: 'menu.md', text: file.replace(title, again) }
	);
	await page.waitForURL(/\/a\/[a-z0-9]+$/);
	expect(await sizes(page, pictures, 4)).toContain('2000x1000');
	await expect(page.getByRole('img', { name: 'The counter' })).toBeVisible();
	expect(await page.locator(pictures).first().getAttribute('src')).not.toBe(address);
	await trashFromPage(page, again);
	await deleteForGood(page, again);
});

test('a file that is no picture says so and changes nothing', async ({ page }) => {
	const title = name('No picture');
	await startDocument(page, title);
	await content.document.write(page, 'Six pies');
	const bad = { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('<html>') };
	await choose(page, () => page.getByRole('button', { name: 'Add picture' }).click(), [bad]);
	await expect(page.getByText('This file can’t be shown as a picture.')).toBeVisible();
	await expect(page.locator('figure.picture')).toHaveCount(0);
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a slide takes pictures, beside its words or alone', async ({ page }) => {
	test.setTimeout(90_000);
	const title = name('Pictured deck');
	await startTile(page, 'slides', title);
	await page.getByRole('button', { name: 'Add slide' }).click();
	await writeSlide(page, ['## The counter', '- Open from seven']);
	const stage = page.locator('.stage');
	const strip = page.getByRole('navigation', { name: 'Slides' });
	await choose(page, () => page.getByRole('button', { name: 'Add picture' }).click(), [photo]);
	await expect(stage.locator('.slide[data-layout="beside"]')).toBeVisible();
	await expect(stage.locator('.pictures img')).toHaveCount(1);
	// Pasted onto the slide, a picture is kept the same way; the caret's words stay.
	await give(page, '.stage [role="textbox"]', 'paste', [small]);
	await expect(stage.locator('.pictures img')).toHaveCount(2);
	await expect(stage.getByRole('listitem')).toHaveText(['Open from seven']);
	// A picture's own key takes it off, and Undo puts it back.
	await stage.locator('.picture').last().hover();
	await stage.getByRole('button', { name: 'Remove picture' }).last().click();
	await expect(stage.locator('.pictures img')).toHaveCount(1);
	await page
		.locator('[data-slot="toaster-item"]')
		.filter({ hasText: 'Picture, slide 1' })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(stage.locator('.pictures img')).toHaveCount(2);
	await stage.getByRole('button', { name: 'Remove picture' }).last().click();
	// Without words, the picture has the slide (the thumbnail and the show draw it so).
	await slideBox(page).click();
	await page.keyboard.press('Control+a');
	await page.keyboard.press('Delete');
	await expect(strip.locator('.slide[data-layout="picture"]')).toBeAttached();
	await saved(page);
	await page.reload();
	expect((await sizes(page, '.thumb .slide[data-layout="picture"] .pictures img', 1))[0]).toBe(
		'2000x1000'
	);

	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download' }).click();
	await page.getByRole('menuitem', { name: 'Slides as Markdown' }).click();
	const file = readFileSync((await (await download).path())!, 'utf8');
	expect(file).toMatch(/!\[\]\[picture-1\][\s\S]*\n\[picture-1\]: data:image\//);
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});

test('a board takes pictures, keeps their proportions, and they are in a picture of it', async ({
	page,
	context
}) => {
	test.setTimeout(90_000);
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const title = name('Pictured board');
	await startTile(page, 'board', title);
	const onBoard = '.kd-surface .kd-shape img';
	await choose(page, () => page.getByRole('button', { name: 'Add picture' }).click(), [photo]);
	expect(await sizes(page, onBoard, 1)).toEqual(['2000x1000']);
	const box = (await page.locator(onBoard).boundingBox())!;
	expect(box.width / box.height).toBeCloseTo(2, 1);
	await give(page, '.kd-surface', 'drop', [small]);
	await sizes(page, onBoard, 2);
	await saved(page);
	await page.reload();
	await sizes(page, onBoard, 2);

	// The menu's picture of the board shows them: the blue of the first is in it.
	const at = (await page.locator(onBoard).first().boundingBox())!;
	await page.mouse.click(at.x + 20, at.y + 20, { button: 'right' });
	await page.getByRole('menuitem', { name: 'Copy as a picture' }).click();
	await expect
		.poll(() =>
			page.evaluate(async () => {
				const [item] = await navigator.clipboard.read();
				if (!item?.types.includes('image/png')) return 'nothing yet';
				const image = await createImageBitmap(await item.getType('image/png'));
				const canvas = new OffscreenCanvas(image.width, image.height);
				const draw = canvas.getContext('2d')!;
				draw.drawImage(image, 0, 0);
				const { data } = draw.getImageData(0, 0, image.width, image.height);
				for (let i = 0; i < data.length; i += 4) {
					if (Math.abs(data[i] - 47) < 12 && Math.abs(data[i + 1] - 107) < 12 && data[i + 2] > 200)
						return 'its blue';
				}
				return 'no blue';
			})
		)
		.toBe('its blue');

	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download' }).click();
	const file = JSON.parse(readFileSync((await (await download).path())!, 'utf8'));
	const assets = file.records.filter((r: { type: string }) => r.type === 'asset');
	expect(assets.map((r: { src: string }) => r.src.slice(0, 11))).toEqual([
		'data:image/',
		'data:image/'
	]);
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
