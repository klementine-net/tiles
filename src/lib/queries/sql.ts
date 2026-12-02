import { ArtifactError } from '../live/error.ts';

/*
 * A query as a card keeps it: which of the workspace's connections it runs through, and its SQL.
 * Tiles runs only a query that reads: one statement that starts as a reading statement does
 * and has no word that writes, outside its quotes and comments. That is a check on the words,
 * not a guarantee (a function can write, and SQL has many dialects): the guarantee is a
 * credential that can only read, which is what the connection should be given.
 */

/** A card's query: a connection of the workspace (its id) and the SQL it runs there. */
export type QuerySource = { connection: string; sql: string };

export const QUERY_LIMITS = {
	/** The SQL of one query, in characters. */
	sql: 10_000,
	/** How long a server may take to answer one request, in milliseconds. */
	timeoutMs: 30_000,
	/** How long its answer may be, in bytes, before it is refused as too large. */
	answerBytes: 2_000_000,
	/** A query's answer is run again this often while a dashboard that shows it is open. */
	refreshMinutes: 15
} as const;

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** True for a source that is a query. */
export const isQuery = (source: unknown): source is QuerySource =>
	typeof source === 'object' && source !== null && 'connection' in source;

/** A query source as someone sent it: a connection's id and SQL that reads. */
export function checkQuerySource(value: unknown, where: string): QuerySource {
	const source = value as { connection?: unknown; sql?: unknown; rows?: unknown; sheet?: unknown };
	if (source.rows !== undefined || source.sheet !== undefined) {
		throw new ArtifactError(
			'query_invalid',
			`${where}: pass \`connection\` and \`sql\`, nothing else.`
		);
	}
	if (typeof source.connection !== 'string' || !ID.test(source.connection)) {
		throw new ArtifactError('query_invalid', `${where}: \`connection\` must be a connection’s id.`);
	}
	if (typeof source.sql !== 'string') {
		throw new ArtifactError('query_invalid', `${where}: \`sql\` must be the query’s text.`);
	}
	return { connection: source.connection, sql: checkSql(source.sql, where) };
}

/**
 * The words that change something and can stand inside a statement that begins as one that
 * reads (a statement that begins otherwise is refused by its first word): a `WITH` whose part
 * inserts, updates, deletes or merges, `SELECT … INTO` (it makes a table), `EXPLAIN ANALYZE`
 * of a write, and the verbs that run or make things. `REPLACE` is only refused as
 * `REPLACE INTO`, since it is also a function that reads.
 */
const WRITES = [
	'insert',
	'update',
	'delete',
	'merge',
	'upsert',
	'into',
	'create',
	'alter',
	'drop',
	'truncate',
	'grant',
	'revoke',
	'copy',
	'call',
	'exec',
	'execute',
	'attach',
	'detach',
	'pragma',
	'vacuum',
	'load',
	'install',
	'lock'
];

/** How a statement that reads begins. */
const READS = ['select', 'with', 'values', 'table', 'show', 'describe', 'desc', 'explain', 'from'];

/**
 * SQL with its quoted text, quoted names and comments blanked out, so only its own words are
 * left to look at: '…' (with '' inside), "…", `…`, […], $tag$…$tag$, -- to the line's end and
 * /* … *\/. Unclosed quotes run to the end.
 */
export function bareWords(sql: string): string {
	let out = '';
	let i = 0;
	while (i < sql.length) {
		const c = sql[i];
		const two = sql.slice(i, i + 2);
		if (two === '--') {
			const end = sql.indexOf('\n', i);
			i = end === -1 ? sql.length : end;
			out += ' ';
		} else if (two === '/*') {
			const end = sql.indexOf('*/', i + 2);
			i = end === -1 ? sql.length : end + 2;
			out += ' ';
		} else if (c === "'" || c === '"' || c === '`') {
			let j = i + 1;
			for (;;) {
				const k = sql.indexOf(c, j);
				if (k === -1) {
					j = sql.length;
					break;
				}
				// A doubled quote is the quote itself, inside.
				if (sql[k + 1] === c) {
					j = k + 2;
					continue;
				}
				j = k + 1;
				break;
			}
			i = j;
			out += c === "'" ? " '' " : ' x ';
		} else if (c === '[') {
			const end = sql.indexOf(']', i + 1);
			i = end === -1 ? sql.length : end + 1;
			out += ' x ';
		} else if (c === '$') {
			const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))?.[0];
			if (tag) {
				const end = sql.indexOf(tag, i + tag.length);
				i = end === -1 ? sql.length : end + tag.length;
				out += " '' ";
			} else {
				out += c;
				i++;
			}
		} else {
			out += c;
			i++;
		}
	}
	return out;
}

/**
 * SQL that reads, trimmed: one statement (a `;` at its end is fine), beginning as a reading
 * statement does, with no word that writes. Throws `query_invalid` for what is no query and
 * `query_not_read_only` for one that would change something.
 */
export function checkSql(sql: string, where: string): string {
	const text = sql.trim();
	if (!text) throw new ArtifactError('query_invalid', `${where}: the query is empty.`);
	if (text.length > QUERY_LIMITS.sql) {
		throw new ArtifactError(
			'query_invalid',
			`${where}: a query is at most ${QUERY_LIMITS.sql} characters.`
		);
	}
	const bare = bareWords(text).toLowerCase();
	const words = bare.match(/[a-z_][a-z0-9_]*/g) ?? [];
	const writes = words.find((word) => WRITES.includes(word));
	if (writes || /\breplace\s+into\b/.test(bare)) {
		throw new ArtifactError(
			'query_not_read_only',
			`${where}: Tiles runs only queries that read, and this one says „${(writes ?? 'replace into').toUpperCase()}“.`
		);
	}
	const statements = bare.split(';').filter((part) => part.trim());
	if (statements.length > 1) {
		throw new ArtifactError('query_invalid', `${where}: one statement at a time.`);
	}
	if (!READS.includes(words[0] ?? '')) {
		throw new ArtifactError(
			'query_not_read_only',
			`${where}: a query begins with SELECT or WITH (or VALUES, SHOW, DESCRIBE, EXPLAIN).`
		);
	}
	return text;
}
