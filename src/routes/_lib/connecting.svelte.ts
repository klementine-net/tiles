import type { Id } from '#convex/_generated/dataModel.js';
import type { AgentWay } from './connect.js';

/**
 * The token Home made in this window and for which agent. It is kept only here, in memory, until
 * the window is closed or reloaded: a person can look at a tile and come back to the command.
 * Only ever set in the browser.
 */
class Connecting {
	made = $state<{ id: Id<'tokens'>; token: string; way: AgentWay } | null>(null);
}

export const connecting = new Connecting();
