/*
 * What the sharing service needs on Cloudflare before its first deploy: the bucket for the copies,
 * the rule that deletes whatever is older than 31 days, and the database, both kept in the EU.
 * Safe to run again: what is there is left alone. R2 has to be switched on for the account first,
 * once and by hand: dashboard, Storage & databases, R2, Overview.
 *
 *   pnpm share:setup           says what is missing
 *   pnpm share:setup --apply   makes it
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NAME, root, wrangler } from './wrangler.mjs';

const apply = process.argv.includes('--apply');
const step = (what, missing, make) => {
	if (!missing) return console.log(`ok       ${what}`);
	console.log(`${apply ? 'making  ' : 'missing '} ${what}`);
	if (apply) make();
};

const buckets = wrangler(['r2', 'bucket', 'list', '--jurisdiction', 'eu']);
const hasBucket = new RegExp(`^name:\\s+${NAME}$`, 'm').test(buckets);
step('the bucket, in the EU', !hasBucket, () =>
	wrangler(['r2', 'bucket', 'create', NAME, '--jurisdiction', 'eu'], { show: true })
);

const rules =
	hasBucket || apply
		? wrangler(['r2', 'bucket', 'lifecycle', 'list', NAME, '--jurisdiction', 'eu'])
		: '';
step('its rule: gone after 31 days', !rules.includes('gone-after-31-days'), () =>
	wrangler(
		[
			'r2',
			'bucket',
			'lifecycle',
			'add',
			NAME,
			'gone-after-31-days',
			'',
			'--expire-days',
			'31',
			'--jurisdiction',
			'eu',
			'--force'
		],
		{ show: true }
	)
);

const databases = () => JSON.parse(wrangler(['d1', 'list', '--json']));
const find = () => databases().find((db) => db.name === NAME);
let database = find();
step('the database, in the EU', !database, () => {
	wrangler(['d1', 'create', NAME, '--jurisdiction', 'eu'], { show: true });
	database = find();
});

const file = join(root, 'wrangler.jsonc');
const config = readFileSync(file, 'utf8');
const id = /"database_id": "([^"]+)"/.exec(config)?.[1];
step('its id in wrangler.jsonc', !database || id !== database.uuid, () =>
	writeFileSync(file, config.replace(`"database_id": "${id}"`, `"database_id": "${database.uuid}"`))
);

if (apply) wrangler(['d1', 'migrations', 'apply', NAME, '--remote'], { show: true });
console.log(
	apply
		? '\nReady: pnpm share:deploy'
		: '\nNothing was changed. To make what is missing: pnpm share:setup --apply'
);
