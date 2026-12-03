import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readStat, readTable } from '../../src/lib/kinds/dashboard/data.ts';
import { TABLE_LIMITS } from '../../src/lib/kinds/tables.ts';
import { ArtifactError } from '../../src/lib/live/error.ts';
import { probe, runQuery, type Connection } from '../../src/lib/queries/run.ts';
import { checkSql } from '../../src/lib/queries/sql.ts';
import { startServers, type Servers } from './servers.ts';

/*
 * A card's query against a real database: Postgres behind Google's MCP Toolbox (servers.ts).
 * What the made-up server of ../queries.test.ts cannot say: which of a real server's 29
 * tools is taken, and how real columns come back. It needs Docker and a large download, so it is
 * a command of its own (`pnpm test:database`), which CI runs on every push.
 */

const SETUP = `
	create table orders (
		id bigint primary key,
		ordered_on date not null,
		ordered_at timestamptz not null,
		region text not null,
		code text,
		amount numeric(12, 2) not null,
		paid boolean not null,
		tags text[],
		meta jsonb
	);
	insert into orders values
		(1, '2026-01-15', '2026-01-15 09:45Z', 'EU', '007', 1200.50, true, '{new,web}', '{"by": "Ada"}'),
		(2, '2026-01-20', '2026-01-20 10:00Z', 'US', '010', 300.00, false, null, null),
		(9007199254740993, '2026-02-03', '2026-02-03 18:30Z', 'EU', null, 1750.25, true, null, null);
	create function add_order() returns bigint language sql as $$
		insert into orders values (3, '2026-03-01', '2026-03-01', 'EU', null, 1, true, null, null) returning id
	$$;
`;

let servers: Servers;
let connection: Connection;

before(async () => {
	servers = await startServers(SETUP);
	const [first] = await probe({ url: servers.url });
	connection = { url: servers.url, tool: first.name, argument: first.argument };
});
after(() => servers?.close());

/** A query as a card runs it: checked first, then sent. */
const ask = (sql: string, o: { timeoutMs?: number } = {}) =>
	runQuery(connection, checkSql(sql, 'The query'), o);

const refusal = async (work: Promise<unknown>): Promise<ArtifactError> => {
	try {
		await work;
	} catch (e) {
		if (e instanceof ArtifactError) return e;
		throw e;
	}
	assert.fail('It was not refused.');
};

test('of all its tools, the one that runs SQL is found, and no other is offered', async () => {
	assert.deepEqual(
		(await probe({ url: servers.url })).map(({ name, argument }) => [name, argument]),
		[['execute_sql', 'sql']]
	);
});

test('a sum per month is a line with the months under it, and the latest one a number', async () => {
	const { rows } = await ask(
		`select date_trunc('month', ordered_on)::date as month, sum(amount) as amount, count(*) as orders
		from orders group by 1 order by 1`
	);
	assert.deepEqual(rows, [
		['month', 'amount', 'orders'],
		['2026-01-01', 1500.5, 2],
		['2026-02-01', 1750.25, 1]
	]);
	assert.deepEqual(readTable(rows), {
		labels: ['2026-01-01', '2026-02-01'],
		series: [
			{ name: 'amount', values: [1500.5, 1750.25] },
			{ name: 'orders', values: [2, 1] }
		]
	});
	assert.equal(readStat(rows)?.value, 1750.25);
	// One value, the shortest query there is; an average, with its sixteen places.
	assert.deepEqual((await ask('select count(*) as orders from orders')).rows, [['orders'], [3]]);
	assert.deepEqual((await ask('select avg(id) as mean from orders where id < 3')).rows, [
		['mean'],
		[1.5]
	]);
});

test('every kind of column comes back as what it holds', async () => {
	const { rows } = await ask(
		'select id, ordered_on, region, code, amount, paid, tags, meta from orders order by id'
	);
	assert.deepEqual(rows, [
		['id', 'ordered_on', 'region', 'code', 'amount', 'paid', 'tags', 'meta'],
		[1, '2026-01-15', 'EU', '007', 1200.5, 'TRUE', '["new","web"]', '{"by":"Ada"}'],
		[2, '2026-01-20', 'US', '010', 300, 'FALSE', null, null],
		// An id longer than a number holds exactly is the id that was stored, not one beside it.
		['9007199254740993', '2026-02-03', 'EU', null, 1750.25, 'TRUE', null, null]
	]);
	// A moment keeps its time, in the zone the server writes it in.
	const [, [at]] = (await ask('select ordered_at from orders where id = 1')).rows;
	assert.equal(new Date(String(at)).toISOString(), '2026-01-15T09:45:00.000Z');
	// One row alone, with nested values.
	assert.deepEqual((await ask('select meta, tags from orders where id = 1')).rows, [
		['meta', 'tags'],
		['{"by":"Ada"}', '["new","web"]']
	]);
});

test('a query that finds nothing is an empty table, and a long one keeps its last rows', async () => {
	assert.deepEqual(await ask("select * from orders where region = 'nowhere'"), {
		rows: [],
		cut: 0
	});
	const long = await ask('select n from generate_series(1, 2000) n');
	assert.equal(long.rows.length, TABLE_LIMITS.rows);
	assert.equal(long.cut, 2000 - (TABLE_LIMITS.rows - 1));
	assert.deepEqual([long.rows[0], long.rows.at(-1)], [['n'], [2000]]);
});

test('what the database refuses is said in its own words', async () => {
	const typo = await refusal(ask('select amuont from orders'));
	assert.equal(typo.code, 'query_failed');
	assert.match(typo.message, /column "amuont" does not exist/);

	// A write inside a function passes the check on the words; the credential that only reads
	// is what stops it.
	const write = await refusal(ask('select add_order()'));
	assert.equal(write.code, 'query_failed');
	assert.match(write.message, /read-only transaction/);
	assert.deepEqual((await ask('select count(*) as orders from orders')).rows, [['orders'], [3]]);
});

test('a query that takes too long or answers too much is given up, and the next one runs', async () => {
	const slow = await refusal(ask('select pg_sleep(20)', { timeoutMs: 1500 }));
	assert.equal(slow.code, 'query_timeout');
	const much = await refusal(ask("select repeat('x', 3000000) as text"));
	assert.equal(much.code, 'query_result_too_large');
	assert.deepEqual((await ask('select 1 as one')).rows, [['one'], [1]]);
});
