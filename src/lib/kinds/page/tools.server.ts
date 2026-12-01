import type { Id } from '#convex/_generated/dataModel.js';
import { parsePageFile, toPageFile } from './file.js';
import { PAGE_LIMITS, PAGE_VERSION, type PageRecord } from './model.js';
import { applyPageOps, readPage, recordName, startRecords } from './ops.js';
import { pageSync } from './sync-rules.js';
import { AgentError, str, type KindTools, type Tool } from '#lib/server/agent-core.js';
import { baseRevOf, createLive, editLive, readLive, type StoredRecord } from '#lib/server/live.js';

/*
 * The agent's tools for a page (a small app a team uses together): make one, read it, change it
 * in place. An agent writes the page's screen as HTML and may fill or change the data the page
 * keeps; here both become the page's records, checked on the way.
 */

const WRITING = [
	'A page is ONE HTML document that runs in a frame of its own in every member’s browser.',
	'Write the markup with inline <style> and <script> only: nothing loads from an address (outside scripts, styles, fonts and images are blocked, and so are fetch and sockets; pictures go in as data: URLs), links to other sites do not open, and a form cannot submit anywhere (handle its submit event yourself). Never make a page contact another host in any way.',
	'The page is styled already in the app’s look, in light and dark: plain headings, text, <button> (class "primary" for the main one, "quiet" for a minor one; a submit button is primary), <input>, <select>, <textarea>, <label>, <table> and <code> look right as they are. For your own parts there are the classes "card" (a surface with a fine line), "row" and "stack" (a line or a column with gaps), "grow" and "muted", and the CSS variables --ground, --surface, --recess, --strong (hover), --ink, --ink-2, --ink-3, --line, --edge, --accent, --accent-ink, --danger, --green and --chart-1 to --chart-4. Write little CSS and no colours of your own, and never strike text through (a finished item is quieter: --ink-3).',
	'Everything a person changes must be kept with `tile.data`, never in a variable alone: what is kept there is shared live with everyone who has the page open and is still there tomorrow.'
].join(' ');

const API = [
	'The page’s script has `tile`:',
	'`tile.ready` (a Promise), `tile.me` ({ name, hue } of the person looking, once ready), `tile.key()` (a random key for a new item),',
	'`tile.data.on(collection, fn)` (calls fn(items) now and after every change by anyone; items are [{ key, value }] sorted by key; returns a function that stops it),',
	'`tile.data.set(collection, key, value)`, `tile.data.remove(collection, key)`, `tile.data.get(collection, key)`, `tile.data.list(collection)`, `tile.data.all()` (all return Promises).',
	`A collection and a key are names of up to ${PAGE_LIMITS.name} letters, digits, "_" or "-"; a value is plain JSON of up to ${PAGE_LIMITS.value} characters; a page keeps up to ${PAGE_LIMITS.items} items.`
].join(' ');

const EXAMPLE = `Example, a shared checklist:
<h1>To do</h1>
<form id="add"><input name="text" placeholder="Add an item" required> <button>Add</button></form>
<ul id="list"></ul>
<script>
  const row = ({ key, value }) => {
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: value.done });
    box.onchange = () => tile.data.set('todos', key, { ...value, done: box.checked });
    const li = document.createElement('li');
    li.append(box, ' ', value.text);
    return li;
  };
  tile.data.on('todos', (items) => document.getElementById('list').replaceChildren(...items.map(row)));
  document.getElementById('add').onsubmit = (event) => {
    event.preventDefault();
    tile.data.set('todos', tile.key(), { text: event.target.elements.text.value, done: false });
    event.target.reset();
  };
</script>`;

const DATA_SCHEMA = {
	type: 'object',
	description:
		'What the page keeps to start with: { collection: { key: value } }, e.g. { "todos": { "a1": { "text": "Book a room", "done": false } } }.'
} as const;

const PAGE_TOOLS: Tool[] = [
	{
		name: 'page_create',
		description: `Make a page: a small app your team opens at a URL and uses together (a poll, a checklist, a sign-up sheet, a tracker, a calculator, a little tool for one job). You write its screen as HTML; what people enter is kept by the page and shared live. ${WRITING} ${API} ${EXAMPLE} Pass \`html\` (and \`data\` to fill it), or a page \`file\` (what Download gives, to bring a page back as it was). Returns the artifact id, the page \`rev\` and the URL to give the user.`,
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string', description: 'Short title shown above the page.' },
				context: { type: 'string', description: 'What the page is for, in a sentence.' },
				html: {
					type: 'string',
					description: `The page: one HTML document or fragment with inline <style> and <script>, up to ${PAGE_LIMITS.html} characters.`
				},
				data: DATA_SCHEMA,
				file: {
					type: 'object',
					description:
						'A page file: { "format": "tiles-page", "title", "version", "html", "data" }.'
				}
			},
			required: ['title']
		}
	},
	{
		name: 'page_read',
		description:
			'Read a page as it is right now, people’s entries included. Returns its `rev`, its `html`, and its `data` ({ collection: { key: value } }: what the page keeps, i.e. what people entered). Read before you edit, and pass the `rev` you read as `baseRev`. With format "file" you get the page file (the same, as one object to keep or push back).',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				format: { type: 'string', enum: ['page', 'file'], description: 'Default: page.' }
			},
			required: ['artifactId']
		}
	},
	{
		name: 'page_edit',
		description: `Change a page in place. \`html\` replaces the page’s screen (send the whole document; people with the page open get the new one at once, their data stays). \`remove\` takes items away, \`set\` puts items; they run in that order as one change. Pass \`baseRev\` from your last page_read: if someone changed what you write since then (the HTML, or an item you set or remove), nothing is written and you get \`changed_since_read\` with what changed; read again and decide. Items you do not name are never touched, and when you change the HTML keep the collections and the shape of the values the page already holds, or people’s entries stop showing. ${WRITING} ${API} Returns the new \`rev\`.`,
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				baseRev: { type: 'number', description: 'The `rev` from your last page_read.' },
				title: { type: 'string', description: 'A new title for the page.' },
				html: { type: 'string', description: 'The page’s new HTML, whole.' },
				remove: {
					type: 'array',
					description:
						'Items to take away: { "collection", "key" } for one, { "collection" } for everything in it.',
					items: {
						type: 'object',
						properties: { collection: { type: 'string' }, key: { type: 'string' } },
						required: ['collection']
					}
				},
				set: {
					type: 'array',
					description: 'Items to put: { "collection", "key", "value" }. A value of null removes.',
					items: {
						type: 'object',
						properties: { collection: { type: 'string' }, key: { type: 'string' }, value: {} },
						required: ['collection', 'key', 'value']
					}
				}
			},
			required: ['artifactId']
		}
	}
];

const toRecord = (record: PageRecord) => ({ id: record.id, json: JSON.stringify(record) });

/** A page's records as they are stored, read and checked. One that cannot be read is left out. */
function pageOn(records: StoredRecord[]): PageRecord[] {
	return records.flatMap((r) => {
		const record = pageSync.read(r.json, r.id);
		return record ? [record] : [];
	});
}

async function pageCreate(args: Record<string, unknown>, token: string, origin: string) {
	const context = args.context === undefined ? undefined : str(args.context, 'context');
	if (args.file !== undefined && (args.html !== undefined || args.data !== undefined)) {
		throw new AgentError('argument_invalid', 'Pass `html` (with `data`) or `file`, not both.');
	}
	let fileTitle: string | undefined;
	let records: PageRecord[];
	if (args.file !== undefined) {
		const file = parsePageFile(args.file);
		fileTitle = file.title;
		records = file.records;
	} else {
		records = startRecords(str(args.html, 'html'), args.data);
	}
	const title = args.title === undefined && fileTitle ? fileTitle : str(args.title, 'title');
	const created = await createLive({
		token,
		kind: 'page',
		title,
		context,
		records: records.map(toRecord),
		schema: PAGE_VERSION
	});
	return {
		artifactId: created.artifactId,
		rev: created.rev,
		items: records.length - 1,
		url: `${origin}/a/${created.artifactId}`,
		note: 'Give this URL to the user. Keep artifactId and rev for page_read and page_edit.'
	};
}

async function pageRead(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const format = args.format ?? 'page';
	if (format !== 'page' && format !== 'file') {
		throw new AgentError('argument_invalid', '`format` must be "page" or "file".');
	}
	const stored = await readLive(token, artifactId, 'page');
	const records = pageOn(stored.records);
	const head = {
		artifactId,
		title: stored.title,
		rev: stored.rev,
		url: `${origin}/a/${artifactId}`
	};
	if (format === 'file') return { ...head, file: toPageFile(stored.title, records) };
	return { ...head, context: stored.context, ...readPage(records) };
}

async function pageEdit(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const edit = await editLive({
		token,
		artifactId,
		kind: 'page',
		baseRev: baseRevOf(args.baseRev, 'page'),
		title: args.title === undefined ? undefined : str(args.title, 'title'),
		name: recordName,
		work: (current) => {
			const changes = applyPageOps(pageOn(current.records), {
				html: args.html,
				set: args.set,
				remove: args.remove
			});
			return { put: changes.put.map(toRecord), remove: changes.remove, result: null };
		}
	});
	if (!edit.changed) return { artifactId, rev: edit.rev, note: 'Nothing to change.' };
	return {
		artifactId,
		rev: edit.rev,
		changed: edit.put + edit.removed,
		url: `${origin}/a/${artifactId}`,
		note: 'Done. People with the page open see it now.'
	};
}

/** Runs a page tool; undefined when `name` is not one. */
function callPageTool(
	name: string,
	args: Record<string, unknown>,
	token: string,
	origin: string
): Promise<unknown> | undefined {
	if (name === 'page_create') return pageCreate(args, token, origin);
	if (name === 'page_read') return pageRead(args, token, origin);
	if (name === 'page_edit') return pageEdit(args, token, origin);
	return undefined;
}

export const pageTools: KindTools = { tools: PAGE_TOOLS, call: callPageTool };
