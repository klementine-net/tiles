/*
 * Sends the sample tiles to a running service and prints their links, for looking at them:
 *   node share/tests/send-samples.ts [http://localhost:5210]
 */
import type { Kind } from '../../src/lib/kinds/records.ts';
import { sendCopy } from '../../src/lib/share/service.ts';
import { SAMPLES, sampleCopy } from './samples.ts';

const base = process.argv[2] ?? 'http://localhost:5210';
for (const kind of Object.keys(SAMPLES) as Kind[]) {
	console.log(kind.padEnd(10), (await sendCopy(base, sampleCopy(kind))).url);
}
