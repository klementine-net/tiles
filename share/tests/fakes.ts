import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { Env } from '../src/server/store.ts';

/*
 * The two stores as a node test has them: D1 is SQLite, with the real migrations in it, and R2 is
 * a map. Only what the code asks of them.
 */
export function fakeEnv(more: Partial<Env> = {}) {
	const db = new DatabaseSync(':memory:');
	const migrations = new URL('../migrations/', import.meta.url);
	for (const name of readdirSync(migrations).sort()) {
		db.exec(readFileSync(new URL(name, migrations), 'utf8'));
	}
	const files = new Map<string, string>();
	const prepare = (sql: string) => {
		let values: SQLInputValue[] = [];
		const statement = {
			bind(...v: SQLInputValue[]) {
				values = v;
				return statement;
			},
			first: async () => db.prepare(sql).get(...values) ?? null,
			all: async () => ({ results: db.prepare(sql).all(...values) }),
			run: async () => void db.prepare(sql).run(...values)
		};
		return statement;
	};
	const COPIES = {
		put: async (key: string, text: string) => void files.set(key, text),
		get: async (key: string) => {
			const text = files.get(key);
			return text === undefined ? null : { body: new Response(text).body };
		},
		async delete(keys: string | string[]) {
			for (const key of [keys].flat()) files.delete(key);
		}
	};
	const env = {
		DB: { prepare },
		COPIES,
		STORAGE_GB: '1',
		USES_A_DAY: '30000',
		...more
	} as unknown as Env;
	return { env, db, files };
}
