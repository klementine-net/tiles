import type { ConvexClient } from 'convex/browser';
import type { Id } from '#convex/_generated/dataModel.js';
import { LIMITS } from '#lib/errors.js';
import { m } from '#lib/paraglide/messages.js';
import { importTile } from './import-tile.js';

/*
 * A new workspace's first tile: a short document that says what Tiles is and where things
 * are, so the first Home is not empty and a person sees a tile before they make one. It is an
 * ordinary document (change it, trash it), written in the language the person reads Tiles in.
 */

/**
 * The example's words as Markdown. Every key and menu item it names is said in the words the
 * screen uses (the same messages), so the two never differ.
 */
export function welcomeMarkdown(): string {
	const home = m.home_title();
	const list = (items: string[]) => items.map((item) => `- ${item}`).join('\n');
	const steps = (items: string[]) => items.map((item, n) => `${n + 1}. ${item}`).join('\n');
	return [
		m.welcome_intro(),
		`## ${m.welcome_start_heading()}`,
		list([
			m.welcome_start_new({ heading: m.band_title(), home }),
			m.welcome_start_import({ action: m.action_import() }),
			m.welcome_start_find({ action: m.find_key() })
		]),
		`## ${m.welcome_agent_heading()}`,
		steps([
			m.welcome_agent_token({ settings: m.nav_settings(), agents: m.tokens_title() }),
			m.welcome_agent_connect(),
			m.welcome_agent_ask({ home })
		]),
		`## ${m.welcome_together_heading()}`,
		list([
			m.welcome_together_note({ action: m.action_add_note() }),
			m.welcome_together_live(),
			m.welcome_together_history({ action: m.action_version_history() })
		]),
		`## ${m.welcome_order_heading()}`,
		list([
			m.welcome_order_projects({ action: m.action_move() }),
			m.welcome_order_pin({ action: m.action_pin() }),
			m.welcome_order_trash({ days: LIMITS.trashDays })
		])
	].join('\n\n');
}

/** Makes the example in a workspace, the way a Markdown file is imported. Answers its id. */
export function startWelcome(
	client: ConvexClient,
	workspaceId: Id<'workspaces'>
): Promise<Id<'artifacts'>> {
	const bytes = new TextEncoder().encode(welcomeMarkdown());
	return importTile(client, {
		workspaceId,
		file: {
			name: `${m.welcome_title()}.md`,
			size: bytes.byteLength,
			arrayBuffer: async () => bytes.buffer as ArrayBuffer
		}
	});
}
