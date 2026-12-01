import { checkRecord, type CardRecord } from './model.ts';

/**
 * What the live sync (src/lib/live/sync.ts) needs to know about a dashboard: the server keeps
 * every card, and a record that arrives must be a valid one, or it is left out instead of
 * breaking the screen.
 */
export const dashboardSync = {
	carries: () => true,
	read: (json: string, id: string): CardRecord | undefined => {
		try {
			const record = checkRecord(JSON.parse(json));
			return record.id === id ? record : undefined;
		} catch {
			return undefined;
		}
	}
};
