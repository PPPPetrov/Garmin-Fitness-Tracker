import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type Database from 'better-sqlite3';
import { openDatabase, promoteZones } from './index.js';

const POWER = [195, 508, 1073, 72, 10, 0, 0];

function addRide(database: Database.Database, id: number, fields: Record<string, number>): void {
  database
    .prepare(
      `INSERT INTO activity (activity_id, activity_type, start_time_local, local_date, imported_at)
       VALUES (?, 'virtual_ride', '2026-12-11 10:00:00', '2026-12-11', '2026-12-31')`,
    )
    .run(id);
  database
    .prepare(`INSERT INTO activity_raw (activity_id, list_json, fetched_at) VALUES (?, ?, '2026-12-31')`)
    .run(id, JSON.stringify({ activityId: id, ...fields }));
}

const powerFields = Object.fromEntries(POWER.map((s, i) => [`powerTimeInZone_${i + 1}`, s]));

function powerZones(database: Database.Database, id: number): unknown[] {
  const row = database
    .prepare(
      `SELECT power_zone_1_s, power_zone_2_s, power_zone_3_s, power_zone_4_s, power_zone_5_s,
              power_zone_6_s, power_zone_7_s FROM activity WHERE activity_id = ?`,
    )
    .get(id) as Record<string, unknown>;
  return Object.values(row);
}

describe('promoteZones', () => {
  it('copies the zones out of the stored list payload, and leaves out what it does not carry', () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, { ...powerFields, hrTimeInZone_1: 5 });

    promoteZones(database);

    assert.deepEqual(powerZones(database, 1), POWER);
    assert.deepEqual(
      database.prepare('SELECT hr_zone_1_s AS one, hr_zone_2_s AS two FROM activity').get(),
      { one: 5, two: null },
    );
  });

  it('touches one ride when given its id', () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, powerFields);
    addRide(database, 2, powerFields);

    promoteZones(database, 2);

    assert.deepEqual(powerZones(database, 1), new Array(7).fill(null));
    assert.deepEqual(powerZones(database, 2), POWER);
  });
});

describe('openDatabase', () => {
  it('fills the power zones of rides already stored when it adds the columns', () => {
    const folder = mkdtempSync(join(tmpdir(), 'garmin-db-'));
    try {
      const path = join(folder, 'old.db');
      const old = openDatabase(path);
      addRide(old, 1, powerFields);
      for (let n = 1; n <= 7; n++) old.exec(`ALTER TABLE activity DROP COLUMN power_zone_${n}_s`);
      old.close();

      const database = openDatabase(path);
      assert.deepEqual(powerZones(database, 1), POWER);
      database.close();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
