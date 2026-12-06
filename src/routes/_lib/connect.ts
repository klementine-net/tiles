/*
 * Connecting an agent, as Home (connect-agent.svelte) and Settings (agent-tokens.svelte) both do
 * it: the token the browser makes, the text to copy for each way in, and what Home shows.
 * Plain TypeScript: a node test reads it.
 */

/** The ways in: the two agents whose command is known, then any other that speaks MCP. */
export const AGENT_WAYS = ['claude', 'codex', 'other'] as const;
export type AgentWay = (typeof AGENT_WAYS)[number];

/** 32 random bytes, base64url, with a prefix secret scanners can recognise. */
export function newToken(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	const b64 = btoa(String.fromCharCode(...bytes));
	return 'tiles_' + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * What a person copies to connect an agent to this app (`origin`) with this token. Claude Code
 * keeps the token in its own settings, the person's (`--scope user`), so that Tiles is there in
 * every folder and not only where the command was run. Codex reads it from an environment
 * variable (`--bearer-token-env-var`), so its first line goes into the shell's profile too.
 */
export function connectText(way: AgentWay, origin: string, token: string): string {
	const url = `${origin}/mcp`;
	const header = `Authorization: Bearer ${token}`;
	if (way === 'claude') {
		return `claude mcp add --scope user --transport http tiles ${url} --header "${header}"`;
	}
	if (way === 'codex') {
		return `export TILES_TOKEN="${token}"\ncodex mcp add tiles --url ${url} --bearer-token-env-var TILES_TOKEN`;
	}
	return `${url}\n${header}`;
}

export type AgentToken = { id: string; mine: boolean; lastUsedAt?: number };

/**
 * What Home says about the person's own agent. Exactly one of:
 * - `none`: nothing to say: the tokens are not read (yet), or an agent of theirs has made or
 *   changed a tile (`lastUsedAt` is the last time one wrote; reading leaves no trace);
 * - `offer`: they have connected none: the ways in;
 * - `run`: the token was made in this window, so its command can still be shown;
 * - `waiting`: a token of theirs has not written yet and its command is gone: the ways in again.
 */
export type ConnectStep = 'none' | 'offer' | 'run' | 'waiting';

export function connectStep(
	tokens: readonly AgentToken[] | undefined,
	madeHere: string | undefined
): ConnectStep {
	const mine = tokens?.filter((token) => token.mine);
	if (!mine || mine.some((token) => token.lastUsedAt !== undefined)) return 'none';
	if (mine.some((token) => token.id === madeHere)) return 'run';
	return mine.length > 0 ? 'waiting' : 'offer';
}
