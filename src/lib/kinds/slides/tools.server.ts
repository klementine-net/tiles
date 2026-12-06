import type { Id } from '#convex/_generated/dataModel.js';
import { parseDeckFile, toDeckFile, type SlideInput } from './deck.js';
import { SLIDE_FIGURES, SLIDES_VERSION, type SlideRecord } from './model.js';
import { applySlidesOps, checkSlides, readSlides, recordName, startRecords } from './ops.js';
import { slidesSync } from './sync-rules.js';
import { AgentError, str, type KindTools, type Tool } from '#lib/server/agent-core.js';
import { baseRevOf, createLive, editLive, readLive, type StoredRecord } from '#lib/server/live.js';

/*
 * The agent's tools for slides (a deck): make one, read it, change it in place. An agent works
 * in slides written as Markdown and names the ones that exist by id (ops.ts); here they become
 * the deck's records, checked on the way.
 */

const SLIDE =
	'A slide is written as Markdown, and its layout follows from what is written: a heading alone (with at most one line under it) is a title slide, one quote ("> …") is a statement, a heading with bullets or paragraphs is a content slide. A picture (`![what it shows](picture:…)`, with the reference picture_add answers) stands beside the words; under a heading alone, or by itself, it takes the slide. Keep a slide short: one heading and a few bullets. Never put a line that is "---" inside a slide (that line separates slides in a deck file).';

const DATA =
	'A slide can show one table or chart under its heading: `data` is { "as": "table" | "bar" | "line" } with either "sheet" (the artifactId of a sheet in the same workspace, and optionally "range" like "A1:C5"), which the slide follows live as the sheet changes, or "rows" (a table the slide carries itself: a list of rows, each a list of numbers, text or null). The first row names the columns and the first column holds the labels; every further column of numbers is a series.';

const SLIDE_SCHEMA = {
	type: 'object',
	properties: {
		text: { type: 'string', description: 'The slide as Markdown.' },
		notes: { type: 'string', description: 'Speaker notes: shown to the presenter only.' },
		data: {
			type: 'object',
			description: DATA,
			properties: {
				as: { type: 'string', enum: [...SLIDE_FIGURES] },
				sheet: { type: 'string', description: 'A sheet’s artifactId.' },
				range: { type: 'string', description: 'The part of the sheet, like "A1:C5".' },
				rows: { type: 'array', items: { type: 'array', items: {} } }
			},
			required: ['as']
		}
	},
	required: ['text']
} as const;

const SLIDES_TOOLS: Tool[] = [
	{
		name: 'slides_create',
		description: `Make a deck of slides your team can open, present and change live. Pass \`slides\` (a list, in order), or \`markdown\` (a whole deck as one text: slides separated by a line that is "---", as slides_read gives it with format "markdown"). ${SLIDE} ${DATA} Returns the artifact id, the deck \`rev\`, the slides with their ids, and the URL to give the user.`,
		inputSchema: {
			type: 'object',
			properties: {
				title: { type: 'string', description: 'Short title shown above the deck.' },
				context: { type: 'string', description: 'What the deck is for, in a sentence.' },
				slides: { type: 'array', description: 'The slides, in order.', items: SLIDE_SCHEMA },
				markdown: {
					type: 'string',
					description:
						'The whole deck as Markdown: slides separated by a line that is "---"; speaker notes in a comment block ("<!-- notes", the notes, "-->").'
				}
			},
			required: ['title']
		}
	},
	{
		name: 'slides_read',
		description:
			'Read a deck as it is right now, people’s changes included. Returns its `rev` and its `slides` in order, each with its `id`, its `title` (its first heading), its `text` (Markdown) and its `notes` and `data` if it has them. Read before you edit, and pass the `rev` you read as `baseRev`. With format "markdown" you get the whole deck as one Markdown text instead.',
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				format: { type: 'string', enum: ['slides', 'markdown'], description: 'Default: slides.' }
			},
			required: ['artifactId']
		}
	},
	{
		name: 'slides_edit',
		description: `Change a deck in place. \`remove\` takes slides out, \`update\` changes slides, \`add\` puts new ones in, \`order\` sets the order of all slides; they run in that order as one change. Pass \`baseRev\` from your last slides_read: if someone changed a slide you write since then, nothing is written and you get \`changed_since_read\` with those slides; read again and decide. What the slides you do not name say is never touched (two that share one place in the order are given places of their own when a slide goes between them). ${SLIDE} ${DATA} Returns the new \`rev\` and the ids of the slides you added.`,
		inputSchema: {
			type: 'object',
			properties: {
				artifactId: { type: 'string' },
				baseRev: { type: 'number', description: 'The `rev` from your last slides_read.' },
				title: { type: 'string', description: 'A new title for the deck.' },
				remove: {
					type: 'array',
					items: { type: 'string' },
					description: 'Ids of the slides to take out.'
				},
				update: {
					type: 'array',
					description:
						'Slides to change, by `id`. Only the keys you pass change; `notes: null` and `data: null` take them off.',
					items: {
						type: 'object',
						properties: {
							id: { type: 'string' },
							text: SLIDE_SCHEMA.properties.text,
							notes: { type: ['string', 'null'] },
							data: { ...SLIDE_SCHEMA.properties.data, type: ['object', 'null'] }
						},
						required: ['id']
					}
				},
				add: {
					type: 'array',
					description:
						'New slides. `after` is the id of the slide to go behind, null for the very start; left out, the slide goes to the end. Several behind the same slide keep the order you give them in.',
					items: {
						...SLIDE_SCHEMA,
						properties: {
							...SLIDE_SCHEMA.properties,
							after: { type: ['string', 'null'], description: 'The id of the slide to go behind.' }
						}
					}
				},
				order: {
					type: 'array',
					items: { type: 'string' },
					description:
						'Every slide’s id, once, in the new order. A slide added in the same call has no id you know yet: place it with `after` instead.'
				}
			},
			required: ['artifactId']
		}
	}
];

const toRecord = (record: SlideRecord) => ({ id: record.id, json: JSON.stringify(record) });

/** The deck's slides on the stored records. One that cannot be read is left out. */
function slidesOn(records: StoredRecord[]): SlideRecord[] {
	return records.flatMap((r) => {
		const record = slidesSync.read(r.json, r.id);
		return record ? [record] : [];
	});
}

/** The slides as an agent gets them back after making or reading a deck's outline: no text. */
const outline = (records: SlideRecord[]) =>
	readSlides(records).map(({ id, title }) => ({ id, title }));

async function slidesCreate(args: Record<string, unknown>, token: string, origin: string) {
	const context = args.context === undefined ? undefined : str(args.context, 'context');
	if (args.slides !== undefined && args.markdown !== undefined) {
		throw new AgentError('argument_invalid', 'Pass `slides` or `markdown`, not both.');
	}
	let fileTitle: string | undefined;
	let slides: SlideInput[];
	if (args.markdown !== undefined) {
		const file = parseDeckFile(str(args.markdown, 'markdown'));
		fileTitle = file.title;
		slides = file.slides;
	} else {
		slides = checkSlides(args.slides);
	}
	const title = args.title === undefined && fileTitle ? fileTitle : str(args.title, 'title');
	const records = startRecords(slides);
	const created = await createLive({
		token,
		kind: 'slides',
		title,
		context,
		records: records.map(toRecord),
		schema: SLIDES_VERSION
	});
	return {
		artifactId: created.artifactId,
		rev: created.rev,
		slides: outline(records),
		url: `${origin}/a/${created.artifactId}`,
		note: 'Give this URL to the user. Keep artifactId and rev for slides_read and slides_edit.'
	};
}

async function slidesRead(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	const format = args.format ?? 'slides';
	if (format !== 'slides' && format !== 'markdown') {
		throw new AgentError('argument_invalid', '`format` must be "slides" or "markdown".');
	}
	const stored = await readLive(token, artifactId, 'slides');
	const slides = readSlides(slidesOn(stored.records));
	const head = {
		artifactId,
		title: stored.title,
		rev: stored.rev,
		url: `${origin}/a/${artifactId}`
	};
	if (format === 'markdown') return { ...head, markdown: toDeckFile(stored.title, slides) };
	return { ...head, context: stored.context, slides };
}

async function slidesEdit(args: Record<string, unknown>, token: string, origin: string) {
	const artifactId = str(args.artifactId, 'artifactId') as Id<'artifacts'>;
	/** The deck as the edit was worked out on, so a slide someone else changed is named by its place. */
	let deck: SlideRecord[] = [];
	const edit = await editLive({
		token,
		artifactId,
		kind: 'slides',
		baseRev: baseRevOf(args.baseRev, 'slides'),
		title: args.title === undefined ? undefined : str(args.title, 'title'),
		name: (id) => recordName(id, deck),
		work: (current) => {
			deck = slidesOn(current.records);
			const changes = applySlidesOps(deck, {
				remove: args.remove,
				update: args.update,
				add: args.add,
				order: args.order
			});
			return {
				put: changes.put.map(toRecord),
				remove: changes.remove,
				result: changes.added
			};
		}
	});
	if (!edit.changed) return { artifactId, rev: edit.rev, note: 'Nothing to change.' };
	return {
		artifactId,
		rev: edit.rev,
		changed: edit.put + edit.removed,
		...(edit.result.length > 0 ? { added: edit.result } : {}),
		url: `${origin}/a/${artifactId}`,
		note: 'Done. People with the deck open see it now.'
	};
}

/** Runs a slides tool; undefined when `name` is not one. */
function callSlidesTool(
	name: string,
	args: Record<string, unknown>,
	token: string,
	origin: string
): Promise<unknown> | undefined {
	if (name === 'slides_create') return slidesCreate(args, token, origin);
	if (name === 'slides_read') return slidesRead(args, token, origin);
	if (name === 'slides_edit') return slidesEdit(args, token, origin);
	return undefined;
}

export const slidesTools: KindTools = {
	tools: SLIDES_TOOLS,
	pictures: true,
	call: callSlidesTool
};
