import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type Database from 'better-sqlite3';
import { openDatabase, promoteFields } from './index.js';

const POWER = [195, 508, 1073, 72, 10, 0, 0];

function addRide(database: Database.Database, id: number, fields: Record<string, unknown>): void {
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

/** The ids of what counts as a ride, in order. */
function rides(database: Database.Database): unknown[] {
  return database.prepare('SELECT activity_id FROM ride ORDER BY activity_id').pluck().all();
}

const garminType = (typeId: number, parentTypeId: number) => ({ activityType: { typeId, parentTypeId } });

function vo2max(database: Database.Database): unknown[] {
  return database.prepare('SELECT vo2max FROM activity ORDER BY activity_id').pluck().all();
}

describe('promoteFields', () => {
  it('copies the zones out of the stored list payload, and leaves out what it does not carry', () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, { ...powerFields, hrTimeInZone_1: 5 });

    promoteFields(database);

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

    promoteFields(database, 2);

    assert.deepEqual(powerZones(database, 1), new Array(7).fill(null));
    assert.deepEqual(powerZones(database, 2), POWER);
  });

  it('copies VO2 max, and leaves a ride without one empty', () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, { vO2MaxValue: 40 });
    addRide(database, 2, powerFields);

    promoteFields(database);

    assert.deepEqual(vo2max(database), [40, null]);
  });

  it('counts as a ride what Garmin files under cycling, and what it gives no type', () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, garminType(10, 2)); // road
    addRide(database, 2, garminType(2, 17)); // cycling itself
    addRide(database, 3, garminType(1, 17)); // running
    addRide(database, 4, garminType(6, 1)); // trail running
    addRide(database, 5, {});

    promoteFields(database);

    assert.deepEqual(rides(database), [1, 2, 5]);
  });

  it('passes over a payload that is not JSON, which would stop the database from opening', () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, { vO2MaxValue: 40 });
    addRide(database, 2, { vO2MaxValue: 41 });
    database.exec(`UPDATE activity_raw SET list_json = '{"cut' WHERE activity_id = 1`);

    promoteFields(database);

    assert.deepEqual(vo2max(database), [null, 41]);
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

  it('fills VO2 max of rides already stored when it adds the column', () => {
    const folder = mkdtempSync(join(tmpdir(), 'garmin-db-'));
    try {
      const path = join(folder, 'old.db');
      const old = openDatabase(path);
      addRide(old, 1, { vO2MaxValue: 40 });
      old.exec('ALTER TABLE activity DROP COLUMN vo2max');
      old.close();

      const database = openDatabase(path);
      assert.deepEqual(vo2max(database), [40]);
      database.close();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('tells rides from other sports already stored when it adds the column', () => {
    const folder = mkdtempSync(join(tmpdir(), 'garmin-db-'));
    try {
      const path = join(folder, 'old.db');
      const old = openDatabase(path);
      addRide(old, 1, garminType(10, 2));
      addRide(old, 2, garminType(1, 17));
      old.exec('DROP VIEW ride');
      old.exec('ALTER TABLE activity DROP COLUMN is_ride');
      old.close();

      const database = openDatabase(path);
      assert.deepEqual(rides(database), [1]);
      database.close();
    } finally {
      rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  it('adds the phases to a plan already saved, and leaves the plan as it was', () => {
    const folder = mkdtempSync(join(tmpdir(), 'garmin-db-'));
    try {
      const path = join(folder, 'old.db');
      const old = openDatabase(path);
      old.exec('ALTER TABLE plan DROP COLUMN phases_json');
      old.exec(`INSERT INTO plan VALUES (1, 'Gran fondo', '2026-11-29', '2026-11-22', 100, 50, '2026-10-25T09:00:00.000Z')`);
      const before = old.prepare('SELECT * FROM plan').get() as object;
      old.close();

      const database = openDatabase(path);
      assert.deepEqual(database.prepare('SELECT * FROM plan').get(), { ...before, phases_json: null });
      database.close();
    } finally {
      rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  it('fills the column on the next opening when the first one was cut off', () => {
    const folder = mkdtempSync(join(tmpdir(), 'garmin-db-'));
    try {
      const path = join(folder, 'old.db');
      const old = openDatabase(path);
      addRide(old, 1, { vO2MaxValue: 40 });
      old.exec('ALTER TABLE activity DROP COLUMN vo2max');
      old.exec(`CREATE TRIGGER cut BEFORE UPDATE ON activity BEGIN SELECT RAISE(ABORT, 'cut off'); END`);
      assert.throws(() => openDatabase(path), /cut off/);
      old.exec('DROP TRIGGER cut');
      old.close();

      const database = openDatabase(path);
      assert.deepEqual(vo2max(database), [40]);
      database.close();
    } finally {
      rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});
