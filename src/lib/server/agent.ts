import { api } from '#convex/_generated/api.js';
import { KIND_TOOLS } from '#lib/kinds/tools.server.js';
import { AgentError, convex, type Tool } from './agent-core.js';

/**
 * The agent's door, shared by the MCP endpoint (/mcp) and the plain HTTP push (/api/push). A
 * token belongs to a workspace; everything an agent makes lands there. Every error carries a
 * stable machine-readable `code` next to the prose (src/lib/errors.ts). What an agent can do
 * with one kind of artifact is that kind's own (src/lib/kinds/tools.server.ts); the tools
 * here are the frame's: they span every kind.
 */
export { AgentError, bearer, describeError } from './agent-core.js';
export { push } from '#lib/kinds/document/tools.server.js';

const FRAME_TOOLS: Tool[] = [
	{
		name: 'tiles_list',
		description:
			'List the workspace’s recent artifacts with their `kind` (document, sheet, board, slides, dashboard or page) and note counts.',
		inputSchema: { type: 'object', properties: {} }
	}
];

export const TOOLS: Tool[] = [...KIND_TOOLS.flatMap((kind) => kind.tools), ...FRAME_TOOLS];

export async function callTool(
	name: string,
	args: Record<string, unknown>,
	token: string,
	origin: string
): Promise<unknown> {
	if (name === 'tiles_list') {
		// MCP's structuredContent must be an object, so the list goes under a key.
		return { artifacts: await convex().query(api.agent.list, { token }) };
	}
	for (const kind of KIND_TOOLS) {
		const result = kind.call(name, args, token, origin);
		if (result) return result;
	}
	throw new AgentError('tool_unknown', `Unknown tool "${name}".`, 404);
}
