import { checkRecord, type PageRecord } from './model.ts';

/**
 * What the live sync (src/lib/live/sync.ts) needs to know about a page: the server keeps every
 * record (the source and the items), and a record that arrives must be a valid one, or it is
 * left out instead of breaking the page.
 */
export const pageSync = {
	carries: () => true,
	read: (json: string, id: string): PageRecord | undefined => {
		try {
			const record = checkRecord(JSON.parse(json));
			return record.id === id ? record : undefined;
		} catch {
			return undefined;
		}
	}
};
