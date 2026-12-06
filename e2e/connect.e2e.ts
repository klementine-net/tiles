import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { deleteForGood, failOnPageErrors, home, name } from './_lib';

/*
 * The way from Home to the person's own agent: choose it, take its command, and the section goes
 * once that agent has made a tile. Where an agent of this user has already made one (a database
 * someone works in), Home has nothing to offer and the test says so.
 */

failOnPageErrors();

const section = (page: Page) => page.getByRole('region', { name: 'Connect your agent' });

/** What axe finds in the section. */
const findings = async (page: Page) =>
	(
		await new AxeBuilder({ page })
			.include('section[aria-labelledby="connect-title"]')
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
			.analyze()
	).violations.flatMap((v) => v.nodes.map((node) => `${v.id}: ${node.target.join(' ')}`));

async function revokeAll(page: Page, agent: string) {
	await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
	const settings = page.getByRole('dialog', { name: 'Settings' });
	await settings.getByRole('button', { name: 'Agents', exact: true }).click();
	const rows = settings.locator('[data-slot="item"]').filter({ hasText: agent });
	await expect(rows.first()).toBeVisible();
	for (let left = await rows.count(); left > 0; left--) {
		await rows.first().getByRole('button', { name: 'Revoke' }).click();
		await expect(rows).toHaveCount(left - 1);
	}
	await page.keyboard.press('Escape');
	await expect(settings).toBeHidden();
}

test('Home connects an agent, and is done with it once the agent has made a tile', async ({
	page,
	context,
	request
}) => {
	test.setTimeout(90_000);
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const title = name('By the agent');
	await home(page);
	// The projects and the tokens are read at the same moment; the rail's projects are there.
	await page.waitForTimeout(1000);
	test.skip(!(await section(page).isVisible()), 'an agent of this user has already made a tile');

	// Offered: three ways in, between what can be started and the projects.
	const ways = section(page).getByRole('button');
	await expect(ways).toHaveText(['Claude Code', 'Codex', 'Another agent']);
	for (const theme of ['light', 'dark'] as const) {
		await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
		expect(await findings(page), `the ways in, ${theme}`).toEqual([]);
	}

	// Chosen: the whole command, and the keyboard is on its Copy key.
	await ways.first().click();
	const copy = section(page).getByRole('button', { name: 'Copy', exact: true });
	await expect(copy).toHaveCount(2);
	await expect(copy.first()).toBeFocused();
	for (const theme of ['light', 'dark'] as const) {
		await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
		expect(await findings(page), `the command, ${theme}`).toEqual([]);
	}
	await copy.first().click();
	await expect(section(page).getByRole('button', { name: 'Copied' })).toBeVisible();
	const command = await page.evaluate(() => navigator.clipboard.readText());
	const origin = new URL(page.url()).origin;
	expect(command).toContain(`claude mcp add --scope user --transport http tiles ${origin}/mcp`);

	// Away and back: the command is still there, for as long as the window is open.
	await page.getByRole('link', { name: 'Trash' }).click();
	await page.waitForURL(/\/trash$/);
	await page.getByRole('link', { name: 'Home' }).first().click();
	await expect(section(page).getByText(command)).toBeVisible();

	// Back to the choice, and after a reload: the token is there, its command is not.
	await page.reload();
	await expect(section(page)).toContainText('Your agent is set up but hasn’t made a tile yet');
	await expect(ways).toHaveCount(3);

	// The agent makes its first tile: it arrives on this page, and the section has done its job.
	const token = /Bearer (\S+)"/.exec(command)![1];
	const made = await request.post('/mcp', {
		headers: { Authorization: `Bearer ${token}` },
		data: {
			jsonrpc: '2.0',
			id: 1,
			method: 'tools/call',
			params: { name: 'document_write', arguments: { title, markdown: 'Made by a test.' } }
		}
	});
	expect((await made.json()).result.isError, 'the agent’s call').toBeUndefined();
	await expect(page.getByRole('main').getByText(title)).toBeVisible();
	await expect(section(page)).toHaveCount(0);

	// Pictures: a drawing it writes itself, and a file its shell sends to an address of its own.
	const call = async (name: string, args: object) => {
		const answer = await request.post('/mcp', {
			headers: { Authorization: `Bearer ${token}` },
			data: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }
		});
		return (await answer.json()).result;
	};
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 30"><rect width="40" height="30" fill="teal"/></svg>`;
	const drawn = (await call('picture_add', { svg })).structuredContent.picture;
	const { upload } = (await call('picture_add', {})).structuredContent;
	const send = () =>
		request.put(upload, {
			headers: { 'Content-Type': 'application/octet-stream' },
			data: Buffer.from(svg)
		});
	const sent = (await (await send()).json()).picture;
	expect((await (await send()).json()).code).toBe('picture_address_used');
	const { artifactId } = JSON.parse((await made.json()).result.content[0].text);
	await call('document_write', {
		artifactId,
		title,
		markdown: `![Teal](${drawn})\n\n![Sent](${sent})\n\n![Inline](data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')})`
	});
	const { structuredContent: now } = await call('document_read', { artifactId });
	expect(now.blocks.map((b: { type: string }) => b.type)).toEqual([
		'picture',
		'picture',
		'picture'
	]);
	expect(now.markdown).not.toContain('data:');
	expect((await call('picture_read', { picture: sent })).structuredContent.svg).toBe(svg);
	expect((await call('picture_add', { data: 'aGVsbG8=' })).structuredContent.code).toBe(
		'picture_invalid'
	);

	// Its token revoked, this user has no agent again, and Home offers one again.
	await revokeAll(page, 'Claude Code');
	await expect(section(page)).toContainText('It makes and changes tiles here while you watch');
	await page
		.locator('[data-slot="item"]')
		.filter({ hasText: title })
		.getByRole('button', { name: `Actions for ${title}` })
		.click();
	await page.getByRole('menuitem', { name: 'Move to trash' }).click();
	await deleteForGood(page, title);
});
