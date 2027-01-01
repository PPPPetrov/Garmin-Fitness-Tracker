import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type Database from 'better-sqlite3';
import { openDatabase } from '../db/index.js';
import { GarminApiError, type DailyVo2max } from '../garmin/client.js';
import { syncVo2max } from './vo2max.js';

const TODAY = '2026-12-31';

function addRide(database: Database.Database, id: number, date: string): void {
  database
    .prepare(
      `INSERT INTO activity (activity_id, activity_type, start_time_local, local_date, imported_at)
       VALUES (?, 'road_biking', ?, ?, '2026-12-31')`,
    )
    .run(id, `${date} 09:00:00`, date);
}

function keep(database: Database.Database, date: string, value: number): void {
  database
    .prepare(`INSERT INTO daily_vo2max (local_date, value, read_at) VALUES (?, ?, '2026-12-31')`)
    .run(date, value);
}

const stored = (database: Database.Database) =>
  database.prepare('SELECT local_date, value FROM daily_vo2max ORDER BY local_date').raw().all();

const day = (date: string, precise: number | null, whole: number | null = null): DailyVo2max => ({
  cycling: { calendarDate: date, vo2MaxPreciseValue: precise, vo2MaxValue: whole },
});

/** Garmin with these days on record, and the spans it was asked for. */
function garmin(days: DailyVo2max[] = []) {
  const asked: [string, string][] = [];
  const fetchSpan = async (from: string, to: string) => {
    asked.push([from, to]);
    return days.filter(({ cycling }) => {
      const date = cycling?.calendarDate;
      return date == null || (date >= from && date <= to);
    });
  };
  return { asked, fetchSpan };
}

describe('the days syncVo2max asks for', () => {
  it('run from the first ride to today, a year at a time', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2025-01-01');
    addRide(database, 2, '2026-06-01');
    const { asked, fetchSpan } = garmin();

    await syncVo2max({ day: TODAY }, database, fetchSpan);

    assert.deepEqual(asked, [
      ['2025-01-01', '2025-12-31'],
      ['2026-01-01', '2026-12-31'],
    ]);
  });

  it('are the last 30 once it has values', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2026-06-01');
    keep(database, '2026-12-20', 40.3);
    const { asked, fetchSpan } = garmin();

    await syncVo2max({ day: TODAY }, database, fetchSpan);

    assert.deepEqual(asked, [['2026-12-01', '2026-12-31']]);
  });

  it('go back to the last stored value when that is older', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2026-06-01');
    keep(database, '2026-08-01', 40.1);
    keep(database, '2026-09-10', 40.3);
    const { asked, fetchSpan } = garmin();

    await syncVo2max({ day: TODAY }, database, fetchSpan);

    assert.deepEqual(asked, [['2026-09-10', '2026-12-31']]);
  });

  it('are the whole history when everything is asked for', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2026-06-01');
    keep(database, '2026-12-20', 40.3);
    const { asked, fetchSpan } = garmin();

    await syncVo2max({ everything: true, day: TODAY }, database, fetchSpan);

    assert.deepEqual(asked, [['2026-06-01', '2026-12-31']]);
  });

  it('are none while there is no ride', async () => {
    const { asked, fetchSpan } = garmin();

    assert.deepEqual(await syncVo2max({ day: TODAY }, openDatabase(':memory:'), fetchSpan), { days: 0 });

    assert.deepEqual(asked, []);
  });
});

describe('what syncVo2max stores', () => {
  it('is the cycling value, the precise one where there is one', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2026-06-01');
    const { fetchSpan } = garmin([
      day('2026-06-01', 40.4, 40),
      day('2026-06-02', null, 41),
      { cycling: null },
      day('2026-06-04', null, null),
      day('2026-06-05', 0, 0),
    ]);

    const result = await syncVo2max({ day: TODAY }, database, fetchSpan);

    assert.deepEqual(stored(database), [
      ['2026-06-01', 40.4],
      ['2026-06-02', 41],
    ]);
    assert.deepEqual(result, { days: 2 });
  });

  it('leaves out a value without a day, which no later read could replace', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2026-06-01');
    const answer = [day(null as unknown as string, 40.1, 40), day('2026-06-01', 40.4, 40)];

    const result = await syncVo2max({ day: TODAY }, database, async () => answer);

    assert.deepEqual(stored(database), [['2026-06-01', 40.4]]);
    assert.deepEqual(result, { days: 1 });
  });

  it('is never the value of a run', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2026-06-01');
    const run = {
      generic: { calendarDate: '2026-06-01', vo2MaxPreciseValue: 50.1, vo2MaxValue: 50 },
      cycling: null,
    };
    const { fetchSpan } = garmin([run]);

    await syncVo2max({ day: TODAY }, database, fetchSpan);

    assert.deepEqual(stored(database), []);
  });

  it('follows a day Garmin no longer gives, and leaves the days it did not ask for', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2026-06-01');
    keep(database, '2026-10-01', 40.1);
    keep(database, '2026-12-10', 40.2);
    keep(database, '2026-12-20', 40.3);
    const { fetchSpan } = garmin([day('2026-12-20', 40.5, 41)]);

    await syncVo2max({ day: TODAY }, database, fetchSpan);

    assert.deepEqual(stored(database), [
      ['2026-10-01', 40.1],
      ['2026-12-20', 40.5],
    ]);
  });

  it('is nothing when one of the years fails', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2025-01-01');
    const fetchSpan = async (from: string) => {
      if (from > '2025-12-31') throw new GarminApiError(500, '/maxmet', '');
      return [day('2025-06-01', 40.4, 40)];
    };

    await assert.rejects(syncVo2max({ day: TODAY }, database, fetchSpan), GarminApiError);

    assert.deepEqual(stored(database), []);
  });

  it('is nothing, without an error, when Garmin answers with an empty page', async () => {
    const database = openDatabase(':memory:');
    addRide(database, 1, '2026-06-01');

    assert.deepEqual(await syncVo2max({ day: TODAY }, database, async () => null), { days: 0 });

    assert.deepEqual(stored(database), []);
  });
});
