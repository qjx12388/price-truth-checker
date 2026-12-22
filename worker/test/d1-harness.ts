import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { D1Database, D1PreparedStatement, D1Result } from '../src/d1-types.js';

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../migrations');

export function createLocalD1(options: { upTo?: string } = {}): {
  db: D1Database;
  sqlite: DatabaseSync;
} {
  const sqlite = new DatabaseSync(':memory:');
  const migrationFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of migrationFiles) {
    if (options.upTo && file > options.upTo) break;
    const ddl = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    sqlite.exec(ddl);
  }

  const wrapStatement = (sql: string, bound: unknown[] = []): D1PreparedStatement => ({
    bind(...values: unknown[]) {
      return wrapStatement(sql, values);
    },
    async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      const stmt = sqlite.prepare(sql);
      const rows = stmt.all(...(bound as never[])) as T[];
      return { results: rows, success: true };
    },
    async first<T = Record<string, unknown>>(): Promise<T | null> {
      const stmt = sqlite.prepare(sql);
      const row = stmt.get(...(bound as never[])) as T | undefined;
      return row ?? null;
    },
    async run(): Promise<D1Result> {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...(bound as never[]));
      return {
        results: [],
        success: true,
        meta: {
          changes: Number(info.changes),
          last_row_id: Number(info.lastInsertRowid),
        },
      };
    },
  });

  const db: D1Database = {
    prepare(query: string) {
      return wrapStatement(query);
    },
    async exec(query: string) {
      sqlite.exec(query);
    },
  };

  return { db, sqlite };
}
