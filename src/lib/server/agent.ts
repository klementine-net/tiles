import { api } from '#convex/_generated/api.js';
import { KIND_TOOLS } from '#lib/kinds/tools.server.js';
import { AgentError, convex, str, type Tool } from './agent-core.js';
import { callPictureTool, keepInline, PICTURE_TOOLS } from './pictures.js';
import { showWindow } from './window.js';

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
			'List the workspace’s recent artifacts with their `kind` (document, sheet, board, slides, dashboard, page or kanban) and note counts.',
		inputSchema: { type: 'object', properties: {} }
	},
	{
		name: 'comments_read',
		description:
			'Read the comments people left on an artifact of any kind. A comment is a short thread: what a person wrote about the artifact, with the replies under it. Each has a number `n` that stays its own in this artifact (“do comment 3” means n = 3), its `text`, its `author`, its `replies` (oldest first; `agent` is true for an agent’s) and a `status`: `open` (it waits for you), `answered` (an agent had the last word) or `resolved` (a person marked it as done). `on` says what the comment is about. `{kind: "whole"}`: the artifact as a whole. `{kind: "record", record, about, detail?}`: one thing in it; `record` is the id the kind’s own read tool returns (a slide’s id from slides_read, a shape’s from board_read, a card’s from dashboard_read, a block’s from document_read, a card’s from kanban_read), `about` is what the thing was called when the comment was written (the thing may be gone by now), and `detail` is the kind’s own addition, such as a sheet’s range B2:C5: the cells the comment is on, where they stand now (they move when rows or columns are put in; there is no `detail` once they were taken out). A thing with `at: {x, y}` is a place rather than the whole thing: on a board `at` is a point on the board’s page, in the same units as a shape’s `x` and `y` in board_read, so the comment is about what lies there (`record` names the page); on a deck `record` is the slide’s id and `at` is in parts of the slide’s width and height from its top left (0.5, 0.5 is its middle). `{kind: "passage", blockId, exact}`: the words `exact` in a document’s block (document_read has the blocks). Open and answered comments come first, by number, resolved ones last; `open` is how many wait for you. Do what an open comment asks with the kind’s own tools, then answer it with comment_answer. Only a person marks a comment as done.',
		inputSchema: {
			type: 'object',
			properties: { artifactId: { type: 'string' } },
			required: ['artifactId']
		}
	},
	{
		name: 'comment_answer',
		description:
			'Answer a comment on an artifact: your reply is added to its thread under your agent’s name, and the comment then counts as answered. Say what you did, or ask what you need to know. A comment a person marked as done takes no answer (`note_resolved`): a person opens it again. You cannot mark a comment as done.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				n: { type: 'number', description: 'The comment’s number, from comments_read.' },
				text: { type: 'string', description: 'Your answer, 1 to 16,000 characters.' }
			},
			required: ['artifactId', 'n', 'text']
		}
	}
];

const TOOLS: Tool[] = [
	...KIND_TOOLS.flatMap((kind) => kind.tools),
	...PICTURE_TOOLS,
	...FRAME_TOOLS
];

/** Only where the desktop app's window is there to be shown. */
const SHOW_TOOL: Tool = {
	name: 'tiles_show',
	description:
		'Bring the Tiles window to the front of the person’s screen, on one artifact (`artifactId`) or on Home. It covers what they are doing, so call it only when they ask to see something in Tiles (“show me”, “open it”), never by yourself after making or changing an artifact.',
	inputSchema: {
		type: 'object',
		properties: {
			artifactId: { type: 'string', description: 'The artifact to show. Left out: Home.' }
		}
	}
};

/** The tools this app offers here. */
export const tools = (): Tool[] => (showWindow() ? [...TOOLS, SHOW_TOOL] : TOOLS);

/** Shows Home, or an artifact of the token's workspace. */
async function show(args: Record<string, unknown>, token: string, origin: string) {
	const window = showWindow();
	if (!window) throw new AgentError('tool_unknown', 'Unknown tool "tiles_show".', 404);
	const artifactId = args.artifactId === undefined ? undefined : str(args.artifactId, 'artifactId');
	// Asked first: only a live token moves the window, and only to what it can reach.
	const { title } = await convex().query(api.agent.find, { token, artifactId });
	const page = artifactId ? `/a/${artifactId}` : '/';
	try {
		await window(page);
	} catch (e) {
		console.error('[agent] the window did not come forward', e);
		throw new AgentError(
			'window_failed',
			'The Tiles window did not come forward. Give the person the URL instead.',
			500
		);
	}
	return { shown: title ?? 'Home', url: `${origin}${page}` };
}

/** An agent's answer to comment `n` of an artifact. */
async function answer(args: Record<string, unknown>, token: string) {
	const artifactId = str(args.artifactId, 'artifactId');
	const { n, text } = args;
	if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) {
		throw new AgentError('argument_invalid', '`n` must be a comment’s number: 1, 2, 3, …');
	}
	// Whether it has any words is the data layer's to say (`note_empty`), as for a person's note.
	if (typeof text !== 'string') {
		throw new AgentError('argument_invalid', '`text` must be a string.');
	}
	return convex().mutation(api.agent.answerNote, { token, artifactId, n, text });
}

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
	if (name === 'comments_read') {
		const artifactId = str(args.artifactId, 'artifactId');
		const read = await convex().query(api.agent.noteThreads, { token, artifactId });
		// A kind may say where the things its comments are on stand now (a sheet's cells).
		const own = KIND_TOOLS.find((kind) => kind.comments?.kind === read.kind)?.comments;
		if (!own) return read;
		return { ...read, comments: await own.standing(read.comments, token, read.artifactId) };
	}
	if (name === 'comment_answer') return answer(args, token);
	if (name === 'tiles_show') return show(args, token, origin);
	const picture = callPictureTool(name, args, token, origin);
	if (picture) return picture;
	for (const kind of KIND_TOOLS) {
		if (!kind.tools.some((tool) => tool.name === name)) continue;
		const sent = kind.pictures ? await keepInline(args, token) : args;
		const result = kind.call(name, sent, token, origin);
		if (result) return result;
	}
	throw new AgentError('tool_unknown', `Unknown tool "${name}".`, 404);
}
