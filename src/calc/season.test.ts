import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openDatabase } from '../db/index.js';
import { eddingtonOf, seasonReview, type RideRecord } from './season.js';

type Row = Record<string, string | number | null>;

const NOW = '2026-06-15';

function history() {
  const database = openDatabase(':memory:');
  let nextId = 1;

  /** A road ride of 30 km, one hour and 300 m of climb, unless told otherwise. */
  const ride = (date: string, row: Row = {}): number => {
    const id = nextId++;
    const full: Row = {
      activity_id: id,
      activity_name: `Ride ${id}`,
      activity_type: 'road_biking',
      start_time_local: `${date} 09:00:00`,
      local_date: date,
      duration_s: 3600,
      distance_m: 30_000,
      elevation_gain_m: 300,
      imported_at: '2027-02-01',
      ...row,
    };
    const names = Object.keys(full);
    database
      .prepare(`INSERT INTO activity (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
      .run(...Object.values(full));
    return id;
  };

  const review = (season: number | 'all' | 'latest', now = NOW) =>
    seasonReview(season, database, now)!;

  return { database, ride, review };
}

const idOf = (record: RideRecord | null) => record?.activity_id ?? null;

describe('eddingtonOf', () => {
  it('is the most days that were each at least as many kilometres long', () => {
    assert.equal(eddingtonOf([10_000, 3_000, 3_000, 2_000]), 3);
    assert.equal(eddingtonOf([5_000, 5_000, 5_000, 5_000]), 4);
  });

  it('does not round a day up', () => {
    assert.equal(eddingtonOf([2_999, 2_999, 2_999]), 2);
  });

  it('is zero without a kilometre ridden', () => {
    assert.equal(eddingtonOf([]), 0);
    assert.equal(eddingtonOf([900]), 0);
  });
});

describe('seasonReview: which season', () => {
  it('opens on the newest season with a ride, not on a new year without one', () => {
    const { ride, review } = history();
    ride('2025-05-01');
    ride('2026-12-30');
    assert.equal(review('latest', '2027-01-01').season, 2026);
  });

  it('knows no season without a ride, and nothing at all before the first import', () => {
    const { database, ride } = history();
    assert.equal(seasonReview('latest', database, NOW), null);
    assert.equal(seasonReview('all', database, NOW), null);
    ride('2026-03-01');
    assert.equal(seasonReview(1999, database, NOW), null);
    assert.equal(seasonReview(NaN, database, NOW), null);
  });

  it('lists every season whole, newest first', () => {
    const { ride, review } = history();
    ride('2024-11-20');
    ride('2025-12-20');
    ride('2026-03-01');
    assert.deepEqual(
      review(2026).seasons.map((s) => [s.year, s.rides]),
      [[2026, 1], [2025, 1], [2024, 1]],
    );
  });
});

describe('seasonReview: against the year before', () => {
  it('holds a season in progress against the same days', () => {
    const { ride, review } = history();
    ride('2024-01-10');
    ride('2025-06-15');
    ride('2025-06-16');
    ride('2026-02-01');
    const season = review(2026);
    assert.equal(season.through, NOW);
    assert.equal(season.before!.rides, 1);
  });

  it('holds a finished season against the whole year', () => {
    const { ride, review } = history();
    ride('2024-01-10');
    ride('2024-12-30');
    ride('2025-02-01');
    const season = review(2025);
    assert.equal(season.through, null);
    assert.equal(season.before!.rides, 2);
    assert.equal(season.before!.km, 60);
  });

  it('does not use the year the history starts in, unless it starts in January', () => {
    const late = history();
    late.ride('2024-09-03');
    late.ride('2025-02-01');
    late.ride('2026-02-01');
    assert.equal(late.review(2025).before, null);
    assert.ok(late.review(2025).months!.every((m) => m.before === null));
    assert.equal(late.review(2026).before!.year, 2025);

    const early = history();
    early.ride('2024-01-31');
    early.ride('2025-02-01');
    assert.equal(early.review(2025).before!.year, 2024);
  });

  it('has nothing to be held against after a year without a ride', () => {
    const { ride, review } = history();
    ride('2023-01-10');
    ride('2025-02-01');
    assert.equal(review(2025).before, null);
  });

  it('keeps the months of the year before while it has no ride by the same day', () => {
    const { ride, review } = history();
    ride('2025-02-01');
    ride('2026-01-20');
    ride('2026-07-01');
    ride('2027-01-02');
    const season = review(2027, '2027-01-04');
    assert.equal(season.before, null);
    assert.equal(season.months![6]!.before, 1);
  });

  it('gives the hours of all twelve months beside the whole year before', () => {
    const { ride, review } = history();
    ride('2024-01-10');
    ride('2025-03-01', { duration_s: 7200 });
    ride('2025-11-01');
    ride('2026-03-01');
    const { months } = review(2026);
    assert.equal(months!.length, 12);
    assert.deepEqual(months![2], { hours: 1, before: 2 });
    assert.deepEqual(months![10], { hours: 0, before: 1 });
  });
});

describe('seasonReview: records', () => {
  it('finds the longest, the longest in time and the highest climb, each with its ride', () => {
    const { ride, review } = history();
    const far = ride('2026-02-01', { distance_m: 100_000 });
    const slow = ride('2026-03-01', { duration_s: 20_000 });
    const high = ride('2026-04-01', { elevation_gain_m: 1500 });
    ride('2025-04-01', { distance_m: 200_000, duration_s: 40_000, elevation_gain_m: 3000 });
    const [all] = review(2026).records;
    assert.deepEqual(all!.distance, {
      activity_id: far,
      activity_name: `Ride ${far}`,
      activity_type: 'road_biking',
      local_date: '2026-02-01',
      value: 100_000,
    });
    assert.equal(idOf(all!.time), slow);
    assert.equal(idOf(all!.climb), high);
  });

  it('leaves a tie with the ride, and the week, that was there first', () => {
    const { ride, review } = history();
    ride('2026-03-02');
    ride('2026-02-02', { start_time_local: '2026-02-02 18:00:00' });
    const first = ride('2026-02-02', { start_time_local: '2026-02-02 07:00:00' });
    ride('2026-03-03');
    const [all] = review(2026).records;
    assert.equal(idOf(all!.distance), first);
    assert.equal(all!.week!.week_start, '2026-02-02');
  });

  it('has no best week when no ride has a time', () => {
    const { ride, review } = history();
    ride('2026-02-01', { duration_s: null });
    assert.equal(review(2026).records[0]!.week, null);
  });

  it('has no record for what was never measured', () => {
    const { ride, review } = history();
    ride('2026-02-01', { activity_type: 'indoor_cycling', distance_m: 0, elevation_gain_m: null });
    const [all] = review(2026).records;
    assert.equal(all!.distance, null);
    assert.equal(all!.climb, null);
    assert.ok(all!.time);
  });

  it('takes the best week by hours, whole over New Year, for the year of its Monday', () => {
    const { ride, review } = history();
    ride('2025-06-02', { duration_s: 5000 });
    ride('2025-12-30');
    ride('2026-01-02');
    ride('2026-03-01', { duration_s: 4000 });
    const now = '2026-12-31';
    assert.deepEqual(review(2025, now).records[0]!.week, {
      week_start: '2025-12-29',
      rides: 2,
      hours: 2,
    });
    assert.equal(review(2026, now).records[0]!.week!.week_start, '2026-02-23');
  });

  it('offers road and mountain only when the season has other rides too', () => {
    const { ride, review } = history();
    ride('2025-02-01');
    ride('2026-02-01', { activity_type: 'virtual_ride' });
    const mountain = ride('2026-02-02', { activity_type: 'mountain_biking', distance_m: 20_000 });
    const { records } = review(2026);
    assert.deepEqual(records.map((r) => r.type), [null, 'mountain_biking']);
    assert.equal(idOf(records[1]!.distance), mountain);
    assert.equal(records[1]!.week!.rides, 1);
    assert.deepEqual(review(2025).records.map((r) => r.type), [null]);
    assert.deepEqual(
      review('all').records.map((r) => r.type),
      [null, 'road_biking', 'mountain_biking'],
    );
  });
});

describe('seasonReview: the Eddington number', () => {
  const kilometres = (n: number) => ({ distance_m: n * 1000 });

  it('adds up the rides of one day', () => {
    const { ride, review } = history();
    ride('2026-02-01', kilometres(1));
    ride('2026-02-01', kilometres(1));
    ride('2026-02-02', kilometres(2));
    assert.equal(review(2026).eddington.number, 2);
  });

  it('counts the days still missing to the next one while it can grow', () => {
    const { ride, review } = history();
    for (const day of ['01', '02', '03']) ride(`2026-02-${day}`, kilometres(3));
    ride('2026-02-04', kilometres(9));
    assert.deepEqual(review(2026).eddington, { number: 3, was: null, next: { km: 4, days: 3 } });
    assert.deepEqual(review('all').eddington, { number: 3, was: null, next: { km: 4, days: 3 } });
  });

  it('gives a finished season the number it ended and began with', () => {
    const { ride, review } = history();
    ride('2024-02-01', kilometres(5));
    ride('2025-02-01', kilometres(5));
    ride('2026-02-01', kilometres(5));
    assert.deepEqual(review(2025).eddington, { number: 2, was: 1, next: null });
    assert.deepEqual(review(2026).eddington, { number: 3, was: 2, next: { km: 4, days: 1 } });
  });
});

describe('seasonReview: all time', () => {
  it('adds up the whole history and is held against nothing', () => {
    const { ride, review } = history();
    ride('2024-09-03');
    ride('2026-02-01');
    const all = review('all');
    assert.equal(all.season, null);
    assert.equal(all.since, '2024-09-03');
    assert.deepEqual(all.totals, { rides: 2, hours: 2, km: 60, elevation_m: 600 });
    assert.equal(all.before, null);
    assert.equal(all.months, null);
  });
});
