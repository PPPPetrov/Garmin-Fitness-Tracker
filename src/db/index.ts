import Database from 'better-sqlite3';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const here = dirname(fileURLToPath(import.meta.url));

let instance: Database.Database | null = null;

/**
 * Open a database at an explicit path and bring its schema up to date.
 * Pass `:memory:` for a throwaway one, as the tests do.
 */
export function openDatabase(path: string): Database.Database {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const database = new Database(path);
  database.exec(readFileSync(join(here, 'schema.sql'), 'utf8'));
  migrate(database);
  return database;
}

export function db(): Database.Database {
  instance ??= openDatabase(config.databasePath);
  return instance;
}

/** `CREATE TABLE IF NOT EXISTS` never adds a column to a table that already exists. */
function migrate(database: Database.Database): void {
  const added: Record<string, string[]> = {
    daily_load: [
      'unmeasured_rides INTEGER NOT NULL DEFAULT 0',
      'estimated_rides INTEGER NOT NULL DEFAULT 0',
      'is_estimated INTEGER NOT NULL DEFAULT 0',
    ],
    activity: [
      'hr_zone_1_s REAL',
      'hr_zone_2_s REAL',
      'hr_zone_3_s REAL',
      'hr_zone_4_s REAL',
      'hr_zone_5_s REAL',
      'estimated_load REAL',
    ],
  };

  for (const [table, columns] of Object.entries(added)) {
    const existing = new Set(
      (database.pragma(`table_info(${table})`) as { name: string }[]).map((c) => c.name),
    );
    for (const definition of columns) {
      const name = definition.split(' ')[0]!;
      if (!existing.has(name)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
    }
  }
}

export function closeDb(): void {
  instance?.close();
  instance = null;
}
