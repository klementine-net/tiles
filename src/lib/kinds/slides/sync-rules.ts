import { checkRecord, type SlideRecord } from './model.ts';

/**
 * What the live sync (src/lib/live/sync.ts) needs to know about a deck: the server keeps every
 * record (one per slide), and a record that arrives must be a valid one, or it is left out
 * instead of breaking the deck.
 */
export const slidesSync = {
	carries: () => true,
	read: (json: string, id: string): SlideRecord | undefined => {
		try {
			const record = checkRecord(JSON.parse(json));
			return record.id === id ? record : undefined;
		} catch {
			return undefined;
		}
	}
};
