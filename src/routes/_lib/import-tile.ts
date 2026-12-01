import type { ConvexClient } from 'convex/browser';
import { api } from '#convex/_generated/api.js';
import type { Id } from '#convex/_generated/dataModel.js';
import { codeOf, errorText } from '#lib/i18n.js';
import { KIND_FILES } from '#lib/kinds/files.js';
import { KIND, KINDS } from '#lib/kinds/index.js';
import {
	ImportError,
	openFile,
	writeSlices,
	type ChosenFile,
	type ImportFailure
} from '#lib/kinds/open-file.js';
import { m } from '#lib/paraglide/messages.js';

/*
 * Import: a file a person chose becomes a new tile. The band on Home and in a project and ⌘K
 * both go through here, so a file is opened the same way everywhere.
 */

const READERS = KINDS.map((kind) => ({ kind, ...KIND_FILES[kind] }));

/** The endings of the files a kind opens, for the system's file chooser. */
export const IMPORT_ACCEPT = [...new Set(READERS.flatMap((reader) => reader.extensions))].join(',');

/** Lets the person choose one file with the system's chooser; null when they close it. */
export function chooseFile(accept: string): Promise<File | null> {
	return new Promise((resolve) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = accept;
		input.hidden = true;
		const done = (file: File | null) => {
			input.remove();
			resolve(file);
		};
		input.addEventListener('change', () => done(input.files?.[0] ?? null), { once: true });
		input.addEventListener('cancel', () => done(null), { once: true });
		document.body.append(input);
		input.click();
	});
}

/**
 * Makes a new tile from a file and answers its id: its kind is the one that opens the file,
 * its title the file's own (else the file's name), filed in `projectId` when given. A file
 * that cannot become a tile throws an ImportError before anything is made. A large file is
 * written in several steps; if one fails, the half-written tile is deleted again.
 */
export async function importTile(
	client: ConvexClient,
	{
		workspaceId,
		projectId,
		file
	}: { workspaceId: Id<'workspaces'>; projectId?: Id<'projects'>; file: ChosenFile }
): Promise<Id<'artifacts'>> {
	const opened = await openFile(file, READERS);
	const [first = [], ...rest] = writeSlices(opened.records);
	const artifactId = await client.mutation(api.artifacts.create, {
		workspaceId,
		projectId,
		title: opened.title ?? KIND[opened.kind].untitled(),
		content: { kind: opened.kind, schema: opened.schema },
		records: first
	});
	try {
		for (const put of rest) await client.mutation(api.live.apply, { artifactId, put, remove: [] });
	} catch (e) {
		// Half a file is not the file: what was made goes again, and the failure is said.
		await client
			.mutation(api.artifacts.trash, { artifactId })
			.then(() => client.mutation(api.artifacts.deleteForGood, { artifactId }))
			.catch(() => undefined);
		throw e;
	}
	return artifactId;
}

const FAILED: Record<ImportFailure, () => string> = {
	unknown: m.import_failed_unknown,
	empty: m.import_failed_empty,
	too_big: m.import_failed_too_big,
	unreadable: m.import_failed_unreadable
};

/** The words for a failed import: why the file is not one to open, or what the server said. */
export const importErrorText = (e: unknown): string =>
	e instanceof ImportError ? FAILED[e.reason]() : errorText(codeOf(e));
