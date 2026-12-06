import { json, type RequestHandler } from '@sveltejs/kit';
import { bearer, callTool, describeError, tools } from '#lib/server/agent.js';
import { PictureAnswer } from '#lib/server/pictures.js';

/**
 * MCP over Streamable HTTP, stateless: one JSON-RPC request in, one JSON response out.
 * Discovery (initialize, tools/list) is open; tools/call needs `Authorization: Bearer <token>`.
 *   claude mcp add --scope user --transport http tiles https://<host>/mcp \
 *     --header "Authorization: Bearer <token>"
 */
const PROTOCOL = '2025-06-18';

type Rpc = {
	jsonrpc?: string;
	id?: string | number | null;
	method?: string;
	params?: Record<string, unknown>;
};

const ok = (id: Rpc['id'], result: unknown) => ({ jsonrpc: '2.0', id, result });
const err = (id: Rpc['id'], code: number, message: string, data?: unknown) => ({
	jsonrpc: '2.0',
	id,
	error: { code, message, ...(data !== undefined ? { data } : {}) }
});

export const POST: RequestHandler = async (event) => {
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		return json(err(null, -32700, 'Parse error', { code: 'body_invalid' }), { status: 400 });
	}
	const token = bearer(event.request);
	const origin = event.url.origin;
	const messages = Array.isArray(body) ? body : [body];
	const responses: unknown[] = [];
	for (const m of messages) {
		const r = await handle(m as Rpc, token, origin);
		if (r) responses.push(r);
	}
	if (responses.length === 0) return new Response(null, { status: 202 });
	return json(Array.isArray(body) ? responses : responses[0], {
		headers: { 'MCP-Protocol-Version': PROTOCOL }
	});
};

async function handle(m: Rpc, token: string | null, origin: string) {
	if (!m || typeof m !== 'object' || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
		return err(m?.id ?? null, -32600, 'Invalid Request', { code: 'body_invalid' });
	}
	if (m.id === undefined) return null; // a notification (e.g. notifications/initialized)
	switch (m.method) {
		case 'initialize':
			return ok(m.id, {
				protocolVersion:
					typeof m.params?.protocolVersion === 'string' ? m.params.protocolVersion : PROTOCOL,
				capabilities: { tools: {} },
				serverInfo: { name: 'tiles', version: '0.0.1' }
			});
		case 'ping':
			return ok(m.id, {});
		case 'tools/list':
			return ok(m.id, { tools: tools() });
		case 'tools/call': {
			const name = m.params?.name;
			if (typeof name !== 'string' || !tools().some((t) => t.name === name)) {
				return err(m.id, -32602, 'Unknown tool', { code: 'tool_unknown' });
			}
			if (!token) return err(m.id, -32001, 'Missing bearer token', { code: 'token_missing' });
			try {
				const args = (m.params?.arguments as Record<string, unknown>) ?? {};
				const result = await callTool(name, args, token, origin);
				if (result instanceof PictureAnswer) {
					const { base64: data, type: mimeType } = result;
					return ok(m.id, { content: [{ type: 'image', data, mimeType }] });
				}
				return ok(m.id, {
					content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
					structuredContent: result
				});
			} catch (e) {
				const { code, detail } = describeError(e);
				return ok(m.id, {
					content: [{ type: 'text', text: `${code}: ${detail}` }],
					structuredContent: { code, detail },
					isError: true
				});
			}
		}
		default:
			return err(m.id, -32601, 'Method not found');
	}
}

export const GET: RequestHandler = () =>
	new Response(null, { status: 405, headers: { Allow: 'POST, DELETE' } });
export const DELETE: RequestHandler = () => new Response(null, { status: 204 });
