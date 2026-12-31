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
  try {
    database.exec(readFileSync(join(here, 'schema.sql'), 'utf8'));
    /* In one piece: a column added but not filled would never be filled by the next opening. */
    database.transaction(migrate)(database);
  } catch (error) {
    database.close();
    throw error;
  }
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
      'power_zone_1_s REAL',
      'power_zone_2_s REAL',
      'power_zone_3_s REAL',
      'power_zone_4_s REAL',
      'power_zone_5_s REAL',
      'power_zone_6_s REAL',
      'power_zone_7_s REAL',
      'estimated_load REAL',
      'vo2max REAL',
    ],
    plan: ['phases_json TEXT'],
  };

  const promoted = new Set(LIST_FIELDS.map(([column]) => column));
  let toPromote = false;
  for (const [table, columns] of Object.entries(added)) {
    const existing = new Set(
      (database.pragma(`table_info(${table})`) as { name: string }[]).map((c) => c.name),
    );
    for (const definition of columns) {
      const name = definition.split(' ')[0]!;
      if (existing.has(name)) continue;
      database.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
      toPromote ||= promoted.has(name);
    }
  }
  if (toPromote) promoteFields(database);
}

/** Each promoted column and the field of Garmin's list response it comes from. */
const LIST_FIELDS: [column: string, field: string][] = [
  ...[1, 2, 3, 4, 5].map((n): [string, string] => [`hr_zone_${n}_s`, `hrTimeInZone_${n}`]),
  ...[1, 2, 3, 4, 5, 6, 7].map((n): [string, string] => [`power_zone_${n}_s`, `powerTimeInZone_${n}`]),
  ['vo2max', 'vO2MaxValue'],
];

/**
 * Copy the time in zone and VO2 max out of the stored list payloads, for one ride or for all.
 *
 * The payload is kept verbatim in `activity_raw`, so this needs no network and can be run
 * again at any time: on import, when the columns are added, and from `backfill`.
 */
export function promoteFields(database: Database.Database, activityId: number | null = null): number {
  const columns = LIST_FIELDS.map(
    ([column, field]) => `${column} = json_extract(raw.list_json, '$.${field}')`,
  ).join(', ');
  return database
    .prepare(
      `UPDATE activity SET ${columns}
         FROM activity_raw AS raw
        WHERE raw.activity_id = activity.activity_id AND json_valid(raw.list_json)
          AND (@id IS NULL OR activity.activity_id = @id)`,
    )
    .run({ id: activityId }).changes;
}

export function closeDb(): void {
  instance?.close();
  instance = null;
}
