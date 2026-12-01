import { ArtifactError } from '../../live/error.ts';
import type { FileText, KindFile } from '../contract.ts';
import { DASHBOARD_FORMAT, parseDashboardFile } from './file.ts';
import { DASHBOARD_VERSION } from './model.ts';
import { startRecords } from './ops.ts';

/**
 * A file as a new dashboard: a .json file that says it is one (`format`). Any other JSON is not
 * a dashboard's (null), so the next kind that keeps .json files is asked.
 */
export function openDashboardFile({ text }: FileText): KindFile | null {
	let file: unknown;
	try {
		file = JSON.parse(text);
	} catch {
		throw new ArtifactError('file_invalid', 'The file is not valid JSON.');
	}
	if ((file as { format?: unknown } | null)?.format !== DASHBOARD_FORMAT) return null;
	const { title, cards } = parseDashboardFile(file);
	return {
		title,
		schema: DASHBOARD_VERSION,
		records: startRecords(cards).map((record) => ({ id: record.id, json: JSON.stringify(record) }))
	};
}
