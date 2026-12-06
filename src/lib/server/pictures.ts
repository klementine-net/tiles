import { api } from '#convex/_generated/api.js';
import { fromBase64, readDataUrl, toBase64 } from '#lib/pictures/bytes.js';
import { takePictures } from '#lib/pictures/markdown.js';
import { readRef, replaceRefs } from '#lib/pictures/ref.js';
import { AgentError, convex, str, type Tool } from './agent-core.js';

/*
 * Pictures for an agent. An agent names a picture by its reference, in every kind that shows
 * one; `picture_add` gives it one, `picture_read` lets it look. A file on the agent's own disk
 * goes to an address of its own, since the agent's shell does not know its token.
 */

export const PICTURE_TOOLS: Tool[] = [
	{
		name: 'picture_add',
		description:
			'Keep a picture for this workspace’s documents, slides and boards, and get its reference (“picture:…”). Pass a drawing as `svg` (its source text) or a small file as `data` (base64). For a file on disk pass nothing: you get an address, good for one file and ten minutes, and the command that sends it there; the answer to that is the reference. PNG, JPEG, WebP, GIF or SVG, 5 MB at most. Then write `![what it shows](picture:…)` on a line of its own in a document or on a slide, or add a shape of type “picture” to a board. A picture no tile names is deleted after a day.',
		inputSchema: {
			type: 'object',
			properties: {
				svg: { type: 'string', description: 'A drawing: the SVG’s source.' },
				data: { type: 'string', description: 'A small file as base64.' }
			}
		}
	},
	{
		name: 'picture_read',
		description:
			'Look at a picture a document, a slide or a board shows, by its reference (“picture:…”). A drawing (SVG) comes as its source.',
		inputSchema: {
			type: 'object',
			properties: { picture: { type: 'string' } },
			required: ['picture']
		}
	}
];

/** An answer that is a picture: the door hands it over as one (src/routes/mcp). */
export class PictureAnswer {
	constructor(
		public type: string,
		public base64: string
	) {}
}

const add = (token: string, bytes: Uint8Array<ArrayBuffer>) =>
	convex().action(api.pictures.addForAgent, { token, data: bytes.buffer });

const added = (picture: string) => ({
	picture,
	note: `Write ![what it shows](${picture}) on a line of its own in a document or on a slide, or add { "type": "picture", "picture": "${picture}", "x": …, "y": … } to a board.`
});

async function pictureAdd(args: Record<string, unknown>, token: string, origin: string) {
	if (args.svg !== undefined && args.data !== undefined) {
		throw new AgentError('argument_invalid', 'Pass `svg` or `data`, not both.');
	}
	if (args.svg !== undefined) {
		return added(await add(token, new TextEncoder().encode(str(args.svg, 'svg'))));
	}
	if (args.data !== undefined) {
		const bytes = fromBase64(str(args.data, 'data').replace(/^data:[^,]*,|\s/g, ''));
		if (!bytes) throw new AgentError('argument_invalid', '`data` must be base64.');
		return added(await add(token, new Uint8Array(bytes)));
	}
	const random = crypto.getRandomValues(new Uint8Array(24));
	const secret = Array.from(random, (b) => b.toString(16).padStart(2, '0')).join('');
	await convex().mutation(api.pictures.openDoor, { token, secret });
	const upload = `${origin}/api/pictures/${secret}`;
	return {
		upload,
		// With a type of its own: without one a request counts as a form of another site.
		command: `curl -sS -T "<file>" -H "Content-Type: application/octet-stream" ${upload}`,
		note: 'Run the command with the path of the picture in place of <file>. It answers with the reference. The address takes one file and is good for ten minutes.'
	};
}

/** A picture larger than this is told, not shown: most agents cannot take it. */
const SHOWN_BYTES = 3_500_000;

async function pictureRead(args: Record<string, unknown>, token: string) {
	const ref = readRef(args.picture);
	if (!ref)
		throw new AgentError('argument_invalid', '`picture` must be a reference (“picture:…”).');
	const { url, type } = await convex().query(api.pictures.openForAgent, { token, name: ref.name });
	const file = await fetch(url);
	if (!file.ok) throw new Error(`The file storage answered ${file.status}.`);
	const about = { picture: ref.ref, type, w: ref.w, h: ref.h };
	if (type === 'image/svg+xml') return { ...about, svg: await file.text() };
	const bytes = new Uint8Array(await file.arrayBuffer());
	if (bytes.length > SHOWN_BYTES) return { ...about, note: 'Too large to show here.' };
	return new PictureAnswer(type, toBase64(bytes));
}

/** Runs a picture tool; undefined when `name` is not one. */
export function callPictureTool(
	name: string,
	args: Record<string, unknown>,
	token: string,
	origin: string
): Promise<unknown> | undefined {
	if (name === 'picture_add') return pictureAdd(args, token, origin);
	if (name === 'picture_read') return pictureRead(args, token);
	return undefined;
}

/**
 * What an agent sent, with the pictures it wrote into its Markdown or into a file (as `data:`
 * addresses) kept as pictures and named by their references.
 */
export async function keepInline<T>(value: T, token: string): Promise<T> {
	const kept = new Map<string, string>();
	const keep = async (url: string) => {
		if (!kept.has(url)) kept.set(url, await add(token, readDataUrl(url).bytes));
		return kept.get(url)!;
	};
	const walk = async (v: unknown): Promise<unknown> => {
		if (typeof v === 'string') {
			if (!v.includes('data:image/')) return v;
			if (v.startsWith('data:image/')) return keep(v);
			const { text, pictures } = takePictures(v);
			const refs = new Map<string, string>();
			for (const [name, url] of Object.entries(pictures)) refs.set(name, await keep(url));
			return replaceRefs(text, refs);
		}
		if (Array.isArray(v)) {
			const out = [];
			for (const entry of v) out.push(await walk(entry));
			return out;
		}
		if (typeof v !== 'object' || v === null) return v;
		const out: [string, unknown][] = [];
		for (const [key, entry] of Object.entries(v)) out.push([key, await walk(entry)]);
		return Object.fromEntries(out);
	};
	return (await walk(value)) as T;
}
