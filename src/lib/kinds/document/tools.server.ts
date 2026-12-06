import { api } from '#convex/_generated/api.js';
import type { Id } from '#convex/_generated/dataModel.js';
import { AgentError, convex, str, type KindTools, type Tool } from '#lib/server/agent-core.js';
import { baseRevOf, createLive, editLive, readLive, type StoredRecord } from '#lib/server/live.js';
import { normalizeBlocks, type Block } from './blocks.ts';
import { diffBlocks, placeBlocks } from './diff.ts';
import { markdownToBlocks } from './markdown.ts';
import {
	checkRecord,
	DOCUMENT_VERSION,
	placedBlocks,
	startRecords,
	type BlockRecord,
	type PlacedBlock
} from './records.ts';
import { blockMarkdown, blocksToMarkdown } from './serialize.ts';

/*
 * What an agent can do with a document: publish one, read it (as Markdown, and block by block
 * with ids), change single blocks by id, replace it whole, and read what its reviewers wrote on
 * it. A document is one record per block, like a sheet's cells: an agent's change touches only
 * the blocks it changes, and a person's work on another paragraph is never written over.
 */

const DOCUMENT_TOOLS: Tool[] = [
	{
		name: 'document_write',
		description:
			'Publish a document for your team to review and rework, as Markdown (preferred) or blocks. Returns the artifact id, its `rev` and the URL to give the user (team members open it signed in). With `artifactId`, the whole document is replaced by what you send: blocks that stayed the same are not touched, and a reworded paragraph keeps its notes. To change a few paragraphs, document_edit is better.',
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string', description: 'Short title shown above the document.' },
				markdown: {
					type: 'string',
					description:
						'The document as Markdown. A picture: `![caption](picture:…)` on a line of its own, with the reference picture_add answers.'
				},
				blocks: {
					type: 'array',
					description:
						'Alternative to markdown: blocks [{type?, text} | {type?, runs:[{text, marks?, href?}]}].',
					items: { type: 'object' }
				},
				context: {
					type: 'string',
					description: 'What you want judged (shown to the reviewers above the document).'
				},
				artifactId: { type: 'string', description: 'An existing document to replace.' },
				baseRev: {
					type: 'number',
					description:
						'With artifactId: the `rev` you last read (document_read). If a block you would change was changed after it, nothing is written and you get `changed_since_read`; read again first.'
				}
			},
			required: ['title']
		}
	},
	{
		name: 'document_read',
		description:
			'Read a document as it is now: `markdown` for the whole, and `blocks` in reading order, each with its `id` (what document_edit and the notes refer to), its `type` and its own `markdown`. Returns `rev`; pass it as `baseRev` when you change the document.',
		inputSchema: {
			type: 'object',
			properties: { artifactId: { type: 'string' } },
			required: ['artifactId']
		}
	},
	{
		name: 'document_edit',
		description:
			'Change single blocks of a document by id (from document_read), leaving everything else as it is. `replace`: [{id, markdown}] (the markdown may hold several blocks; the first keeps the id and its notes). `insert`: [{markdown, after?: id, before?: id}] (neither: at the end). `remove`: [ids]. List items keep their nesting: `level` on an op shifts the list items it brings. Pass `baseRev`.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				baseRev: { type: 'number', description: 'The `rev` from document_read.' },
				title: { type: 'string', description: 'A new title.' },
				replace: { type: 'array', items: { type: 'object' } },
				insert: { type: 'array', items: { type: 'object' } },
				remove: { type: 'array', items: { type: 'string' } }
			},
			required: ['artifactId']
		}
	},
	{
		name: 'document_notes',
		description:
			'Read the reviewers’ threads on a document, in reading order. Each thread quotes the exact text it is attached to (`exact`; empty for a caret note between words), the block it is in (`blockId`, `blockText`), its author, its `state` (open | resolved) and its `replies` (oldest first). A thread whose passage is no longer in the document is `detached`.',
		inputSchema: {
			type: 'object',
			properties: { artifactId: { type: 'string' } },
			required: ['artifactId']
		}
	}
];

const json = (record: BlockRecord) => ({ id: record.id, json: JSON.stringify(record) });

/** The stored records as blocks in reading order; a record that does not read is left out. */
function blocksOn(records: StoredRecord[]): PlacedBlock[] {
	const read: BlockRecord[] = [];
	for (const r of records) {
		try {
			read.push(checkRecord(JSON.parse(r.json)));
		} catch {
			// Not a block: nothing an agent can work on.
		}
	}
	return placedBlocks(read);
}

/** The blocks an agent sent: Markdown, or blocks. Never empty. */
function blocksOf(args: Record<string, unknown>, where = ''): Block[] {
	let blocks: Block[];
	if (typeof args.markdown === 'string') blocks = markdownToBlocks(args.markdown);
	else if (args.blocks !== undefined) {
		const r = normalizeBlocks(args.blocks);
		if ('error' in r) throw new AgentError('blocks_invalid', r.error);
		blocks = r.blocks;
	} else throw new AgentError('document_missing', `${where}Pass \`markdown\` or \`blocks\`.`);
	if (blocks.length === 0) {
		throw new AgentError('document_empty', `${where}The document has no content.`);
	}
	return blocks;
}

/** Publishes a document or replaces one; also behind the plain HTTP push (/api/push). */
export async function push(args: Record<string, unknown>, token: string, origin: string) {
	const title = str(args.title, 'title');
	const context = args.context === undefined ? undefined : str(args.context, 'context');
	const blocks = blocksOf(args);
	if (args.artifactId === undefined) {
		if (args.baseRev !== undefined) {
			throw new AgentError('argument_invalid', '`baseRev` needs `artifactId`.');
		}
		const created = await createLive({
			token,
			kind: 'document',
			title,
			context,
			records: startRecords(blocks).map(json),
			schema: DOCUMENT_VERSION
		});
		return {
			artifactId: created.artifactId,
			rev: created.rev,
			blockCount: blocks.length,
			url: `${origin}/a/${created.artifactId}`,
			note: 'Give this URL to the user. Keep artifactId and rev for document_read, document_edit and document_notes.'
		};
	}
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const edit = await editLive({
		token,
		artifactId,
		kind: 'document',
		baseRev: baseRevOf(args.baseRev, 'document'),
		title,
		work: (current) => {
			const diff = diffBlocks(blocksOn(current.records), blocks);
			return { put: diff.put.map(json), remove: diff.remove, result: diff.ids };
		}
	});
	return {
		artifactId,
		rev: edit.rev,
		blockCount: blocks.length,
		changed: edit.put,
		removed: edit.removed,
		url: `${origin}/a/${artifactId}`,
		note: edit.changed
			? 'Written. The URL the user already has shows it.'
			: 'Nothing changed: the document already reads like this.'
	};
}

async function read(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const stored = await readLive(token, artifactId, 'document');
	const blocks = blocksOn(stored.records);
	return {
		artifactId,
		title: stored.title,
		context: stored.context,
		rev: stored.rev,
		url: `${origin}/a/${artifactId}`,
		markdown: blocksToMarkdown(blocks),
		blocks: blocks.map((b) => ({
			id: b.id,
			type: b.type,
			...(b.type === 'list-item' ? { level: b.level ?? 0 } : {}),
			markdown: blockMarkdown(b)
		}))
	};
}

type Op = Record<string, unknown>;

function opsOf(value: unknown, name: string): Op[] {
	if (value === undefined) return [];
	if (!Array.isArray(value) || !value.every((op) => op && typeof op === 'object')) {
		throw new AgentError('argument_invalid', `\`${name}\` must be a list of objects.`);
	}
	return value as Op[];
}

/** List items brought by an op, moved `shift` levels deeper (never above the top). */
function shifted(blocks: Block[], shift: number): Block[] {
	return blocks.map((b) =>
		b.type === 'list-item' ? { ...b, level: Math.max(0, Math.min(9, (b.level ?? 0) + shift)) } : b
	);
}

function levelOf(op: Op, where: string): number | undefined {
	if (op.level === undefined) return undefined;
	if (typeof op.level !== 'number' || !Number.isInteger(op.level) || op.level < 0 || op.level > 9) {
		throw new AgentError(
			'argument_invalid',
			`${where}: \`level\` must be a whole number from 0 to 9.`
		);
	}
	return op.level;
}

async function edit(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const replace = opsOf(args.replace, 'replace');
	const insert = opsOf(args.insert, 'insert');
	const remove = args.remove === undefined ? [] : args.remove;
	if (!Array.isArray(remove) || !remove.every((id) => typeof id === 'string')) {
		throw new AgentError('argument_invalid', '`remove` must be a list of block ids.');
	}
	const done = await editLive({
		token,
		artifactId,
		kind: 'document',
		baseRev: baseRevOf(args.baseRev, 'document'),
		title: args.title === undefined ? undefined : str(args.title, 'title'),
		work: (current) => {
			const blocks = blocksOn(current.records);
			const byId = new Map(blocks.map((b) => [b.id, b]));
			const known = (id: unknown, where: string): PlacedBlock => {
				const block = typeof id === 'string' ? byId.get(id) : undefined;
				if (!block) {
					throw new AgentError(
						'block_not_found',
						`${where}: no block "${String(id)}" in the document. Read it again for the ids.`
					);
				}
				return block;
			};
			for (const [i, id] of (remove as string[]).entries()) known(id, `remove[${i}]`);

			// Each existing block becomes what replaces it (or nothing); inserts go next to it.
			const replaced = new Map<string, Block[]>();
			for (const [i, op] of replace.entries()) {
				const where = `replace[${i}]`;
				const old = known(op.id, where);
				const parsed = blocksOf(op, `${where}: `);
				// List items stay at the depth of the item they replace unless told otherwise.
				const shift = levelOf(op, where) ?? (old.type === 'list-item' ? (old.level ?? 0) : 0);
				replaced.set(old.id, shifted(parsed, shift));
			}
			const before = new Map<string, Block[]>();
			const after = new Map<string, Block[]>();
			const atEnd: Block[] = [];
			for (const [i, op] of insert.entries()) {
				const where = `insert[${i}]`;
				const parsed = shifted(blocksOf(op, `${where}: `), levelOf(op, where) ?? 0);
				if (op.after !== undefined) {
					const at = known(op.after, `${where}.after`);
					after.set(at.id, [...(after.get(at.id) ?? []), ...parsed]);
				} else if (op.before !== undefined) {
					const at = known(op.before, `${where}.before`);
					before.set(at.id, [...(before.get(at.id) ?? []), ...parsed]);
				} else atEnd.push(...parsed);
			}

			const gone = new Set(remove as string[]);
			const next: Block[] = [];
			const kept: (PlacedBlock | undefined)[] = [];
			const changed = new Set<number>();
			const add = (block: Block, from?: PlacedBlock, isChange = false) => {
				if (isChange) changed.add(next.length);
				next.push(block);
				kept.push(from);
			};
			for (const block of blocks) {
				for (const b of before.get(block.id) ?? []) add(b);
				const replacement = replaced.get(block.id);
				if (gone.has(block.id)) {
					// removed (a replacement for it is dropped with it)
				} else if (replacement) {
					replacement.forEach((b, k) => (k === 0 ? add(b, block, true) : add(b)));
				} else add(block, block);
				for (const b of after.get(block.id) ?? []) add(b);
			}
			for (const b of atEnd) add(b);

			const placed = placeBlocks(next, kept, changed);
			return {
				put: placed.put.map(json),
				remove: [...gone],
				result: placed.ids.filter((id) => !byId.has(id))
			};
		}
	});
	return {
		artifactId,
		rev: done.rev,
		changed: done.put,
		removed: done.removed,
		...(done.result.length ? { added: done.result } : {}),
		url: `${origin}/a/${artifactId}`
	};
}

function callDocumentTool(
	name: string,
	args: Record<string, unknown>,
	token: string,
	origin: string
): Promise<unknown> | undefined {
	switch (name) {
		case 'document_write':
			return push(args, token, origin);
		case 'document_read':
			return read(args, token, origin);
		case 'document_edit':
			return edit(args, token, origin);
		case 'document_notes': {
			const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
			return convex().query(api.agent.results, { token, artifactId });
		}
	}
	return undefined;
}

export const documentTools: KindTools = {
	tools: DOCUMENT_TOOLS,
	pictures: true,
	call: callDocumentTool
};
