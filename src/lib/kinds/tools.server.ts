import type { KindTools } from '#lib/server/agent-core.js';
import { boardTools } from './board/tools.server.js';
import { dashboardTools } from './dashboard/tools.server.js';
import { documentTools } from './document/tools.server.js';
import { kanbanTools } from './kanban/tools.server.js';
import { pageTools } from './page/tools.server.js';
import { sheetTools } from './sheet/tools.server.js';
import { slidesTools } from './slides/tools.server.js';

/** What an agent can do, kind by kind: one entry per kind (contract.ts). */
export const KIND_TOOLS: KindTools[] = [
	documentTools,
	boardTools,
	sheetTools,
	slidesTools,
	dashboardTools,
	pageTools,
	kanbanTools
];
