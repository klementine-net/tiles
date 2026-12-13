import { expect, test } from '@playwright/test';
import {
	connectAgent,
	deleteForGood,
	failOnPageErrors,
	home,
	name,
	rail,
	trashFromPage
} from './_lib.ts';

/*
 * An agent's edit that meets someone's change (`changed_since_read`): what the agent is told by
 * default, and what its person sets in Settings › Agents instead (`agent-clash.svelte`). The
 * setting stays off at the end, as it began.
 */

failOnPageErrors();

test('a refused edit tells the agent to decide, or what its person asked for instead', async ({
	page,
	request
}) => {
	await home(page);
	const agent = await connectAgent(page, request, name('Clash agent'));
	const title = name('Clash sheet');
	const made = await agent.call('sheet_create', { title, rows: [['start']] });
	const { artifactId, rev } = made as { artifactId: string; rev: number };

	// A1 changes after the agent read the sheet; its edit of A1 from that read is refused.
	await agent.call('sheet_edit', { artifactId, write: [{ at: 'A1', rows: [['theirs']] }] });
	const refused = async () =>
		(await agent.call('sheet_edit', {
			artifactId,
			baseRev: rev,
			write: [{ at: 'A1', rows: [['mine']] }]
		})) as { code: string; detail: string };
	const decide = `Changed since rev ${rev}: A1. Read the sheet again, then decide.`;
	expect(await refused()).toEqual({ code: 'changed_since_read', detail: decide });

	// The person tells their agents what to do instead: the field starts with a sentence.
	const settings = page.getByRole('dialog', { name: 'Settings' });
	const open = async () => {
		await rail(page).getByRole('button', { name: 'Settings' }).click();
		await settings.getByRole('button', { name: 'Agents' }).click();
	};
	await open();
	const words = settings.getByLabel('What your agent is told');
	await expect(words).toBeHidden();
	await settings.getByRole('button', { name: 'Tell it' }).click();
	await expect(settings.getByRole('button', { name: 'Tell it' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await expect(words).not.toHaveValue('');
	await words.fill('Ask me first.');
	await words.blur();
	const told = `Changed since rev ${rev}: A1. Read the sheet again. The person you work for asks: Ask me first.`;
	await expect.poll(async () => (await refused()).detail).toBe(told);
	// Nothing was written by the refused edits.
	const read = (await agent.call('sheet_read', { artifactId })) as { rows: unknown[][] };
	expect(read.rows[0][0]).toBe('theirs');

	// The words are there when Settings opens again.
	await page.keyboard.press('Escape');
	await expect(settings).toBeHidden();
	await open();
	await expect(words).toHaveValue('Ask me first.');

	// Back to the default: the field goes, and the agent decides for itself again.
	await settings.getByRole('button', { name: 'Let it decide' }).click();
	await expect(words).toBeHidden();
	await expect.poll(async () => (await refused()).detail).toBe(decide);
	await page.keyboard.press('Escape');
	await expect(settings).toBeHidden();

	await agent.leave();
	await page.goto(`/a/${artifactId}`);
	await trashFromPage(page, title);
	await deleteForGood(page, title);
});
