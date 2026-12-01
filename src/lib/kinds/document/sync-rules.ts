import { checkRecord, type BlockRecord } from './records.ts';

/**
 * What the live sync (src/lib/live/sync.ts) needs to know about a document: the server keeps
 * every record (its blocks), and a record that arrives must be a valid one, or it is left out
 * instead of breaking the paper.
 *
 * Typing is sent in bursts of 300 ms: a third as many writes as letter by letter, and still
 * on the other screens within about a third of a second (each change sends them only the
 * changed blocks, live.changes).
 */
export const documentSync = {
	delay: 300,
	carries: () => true,
	read: (json: string, id: string): BlockRecord | undefined => {
		try {
			const record = checkRecord(JSON.parse(json));
			return record.id === id ? record : undefined;
		} catch {
			return undefined;
		}
	}
};
