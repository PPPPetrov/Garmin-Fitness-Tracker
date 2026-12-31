import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import { dailyInputs, otherSports, powerCurveHeldBack, recomputeDailyLoad } from '../calc/load.js';
import { performanceReport } from '../calc/performance.js';
import { rideDetail } from '../calc/ride.js';
import { seasonReview } from '../calc/season.js';
import { weeksInRange } from '../calc/weeks.js';
import { zonesInRange } from '../calc/zones.js';
import { openDatabase } from './index.js';

type Row = Record<string, string | number | null>;

function add(database: Database.Database, id: number, date: string, row: Row): void {
  const full: Row = {
    activity_id: id,
    start_time_local: `${date} 09:00:00`,
    local_date: date,
    duration_s: 3600,
    moving_duration_s: 3600,
    imported_at: '2026-12-31',
    ...row,
  };
  const names = Object.keys(full);
  database
    .prepare(`INSERT INTO activity (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
    .run(...Object.values(full));
}

const ROAD: Row = { activity_type: 'road_biking', activity_training_load: 100, avg_hr: 140, distance_m: 40_000 };

/** A run with everything a ride could be mistaken for: load, zones, power and a guess at an FTP. */
const RUN: Row = {
  activity_type: 'running',
  is_ride: 0,
  activity_training_load: 80,
  training_stress_score: 60,
  distance_m: 10_000,
  avg_hr: 150,
  avg_power: 290,
  normalized_power: 300,
  ftp_at_ride: 330,
  vo2max: 55,
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`hr_zone_${n}_s`, 700])),
};

const RUN_BEFORE = 1;
const ROAD_RIDE = 2;
const RUN_SAME_DAY = 3;

/** One road ride on 1 June 2026, a run the same day and another a month before it. */
function mixed(): Database.Database {
  const database = openDatabase(':memory:');
  add(database, RUN_BEFORE, '2026-05-01', RUN);
  add(database, ROAD_RIDE, '2026-06-01', ROAD);
  add(database, RUN_SAME_DAY, '2026-06-01', RUN);
  return database;
}

function addPowerCurve(database: Database.Database, id: number, status: string): void {
  database
    .prepare(`INSERT INTO fit_file (activity_id, status, updated_at) VALUES (?, ?, '2026-12-31')`)
    .run(id, status);
  for (const seconds of [180, 300, 600, 1200]) {
    database
      .prepare('INSERT INTO power_curve (activity_id, duration_s, watts) VALUES (?, ?, ?)')
      .run(id, seconds, 400 - seconds / 10);
  }
}

const loadDays = (database: Database.Database) =>
  database.prepare('SELECT MIN(local_date) AS first, COUNT(*) AS days FROM daily_load').get();

describe('a history with other sports in it', () => {
  it('counts only the rides, in every figure', () => {
    const database = mixed();
    const inputs = dailyInputs(database)!;
    assert.equal(inputs.from, '2026-06-01');
    assert.equal(inputs.perDay.get('2026-06-01')!.load, 100);
    assert.deepEqual(
      weeksInRange('2026-01-01', '2026-12-31', database).map((w) => [w.rides, w.km]),
      [[1, 40]],
    );
    assert.equal(seasonReview(2026, database, '2026-06-15')!.totals.rides, 1);
    assert.equal(zonesInRange('2026-05-01', '2026-06-30', database).heartRate.period.ridesTotal, 1);
  });

  it('keeps the watts, the FTP and the VO2 max of a run out of the performance figures', () => {
    const database = mixed();
    addPowerCurve(database, RUN_BEFORE, 'parsed');
    addPowerCurve(database, RUN_SAME_DAY, 'pending');

    const report = performanceReport(database, '2026-06-15');
    assert.equal(report.efficiency.rides, 0);
    assert.deepEqual(report.criticalPower.months, []);
    assert.deepEqual(report.criticalPower.window.bests, []);
    assert.deepEqual(report.vo2max, []);
    assert.equal(powerCurveHeldBack(undefined, undefined, database), 0);
  });

  it('takes the scale of the estimated load from rides alone', () => {
    const database = openDatabase(':memory:');
    for (let n = 1; n <= 10; n++) add(database, n, `2026-04-${String(n).padStart(2, '0')}`, RUN);
    add(database, 11, '2026-06-01', { ...ROAD, avg_hr: null, training_stress_score: 50 });

    recomputeDailyLoad(database, '2026-06-02');

    assert.equal(
      database.prepare('SELECT estimated_load FROM activity WHERE activity_id = 11').pluck().get(),
      null,
    );
  });

  it('knows no ride by the id of a run', () => {
    const database = mixed();
    assert.equal(rideDetail(RUN_BEFORE, database), null);
    assert.equal(rideDetail(ROAD_RIDE, database)!.compared, 0);
  });

  it('counts what it leaves out', () => {
    assert.equal(otherSports(mixed()), 2);
    assert.equal(otherSports(openDatabase(':memory:')), 0);
  });
});

describe('the stored load series when a ride turns out to be another sport', () => {
  it('drops the days before the first ride that is left', () => {
    const database = openDatabase(':memory:');
    add(database, 1, '2026-05-01', ROAD);
    add(database, 2, '2026-06-01', ROAD);
    recomputeDailyLoad(database, '2026-06-02');
    assert.deepEqual(loadDays(database), { first: '2026-05-01', days: 33 });

    database.exec('UPDATE activity SET is_ride = 0 WHERE activity_id = 1');
    recomputeDailyLoad(database, '2026-06-02');
    assert.deepEqual(loadDays(database), { first: '2026-06-01', days: 2 });
  });

  it('is empty once no ride is left', () => {
    const database = openDatabase(':memory:');
    add(database, 1, '2026-06-01', ROAD);
    recomputeDailyLoad(database, '2026-06-02');

    database.exec('UPDATE activity SET is_ride = 0');
    assert.equal(recomputeDailyLoad(database, '2026-06-02'), null);
    assert.deepEqual(loadDays(database), { first: null, days: 0 });
  });
});

describe('the queries', () => {
  it('read the table of every sport only where a run is meant to be seen', () => {
    const src = fileURLToPath(new URL('..', import.meta.url));
    const found = (readdirSync(src, { recursive: true }) as string[])
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .flatMap((file) =>
        [...readFileSync(join(src, file), 'utf8').matchAll(/\b(?:FROM|JOIN)\s+activity\b[^'`]*/g)].map(
          ([query]) => `${file.replaceAll('\\', '/')}: ${query}`,
        ),
      );
    assert.deepEqual(found.sort(), [
      'calc/load.ts: FROM activity WHERE is_ride = 0',
      'sync/import.ts: FROM activity',
      'sync/import.ts: FROM activity WHERE activity_id = ?',
    ]);
  });
});
