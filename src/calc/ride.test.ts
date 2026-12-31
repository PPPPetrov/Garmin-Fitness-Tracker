import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openDatabase } from '../db/index.js';
import { addDays } from './load.js';
import { rideDetail, usualOf } from './ride.js';

/** The ride every test opens. The others are placed around it. */
const RIDE = 1;
const DATE = '2026-06-15';

type Row = Record<string, string | number | null>;

const DEFAULTS: Row = {
  activity_name: 'Evening ride',
  activity_type: 'road_biking',
  start_time_local: `${DATE} 09:00:00`,
  local_date: DATE,
  duration_s: 3600,
  distance_m: 30_000,
  elevation_gain_m: 300,
  avg_hr: 140,
  activity_training_load: 60,
  imported_at: '2026-06-16',
};

function empty() {
  const database = openDatabase(':memory:');
  let nextId = RIDE;

  const insert = (table: string, row: Row) => {
    const names = Object.keys(row);
    database
      .prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
      .run(...Object.values(row));
  };

  /** A ride a number of days before the opened one, at nine in the morning unless told otherwise. */
  const ride = (daysBefore: number, row: Row = {}): number => {
    const id = nextId++;
    const date = addDays(DATE, -daysBefore);
    insert('activity', {
      ...DEFAULTS,
      activity_id: id,
      local_date: date,
      start_time_local: `${date} 09:00:00`,
      ...row,
    });
    return id;
  };

  const power = (id: number, watts: Record<number, number>, status = 'parsed') => {
    insert('fit_file', { activity_id: id, status, updated_at: '2026-06-16' });
    for (const [seconds, value] of Object.entries(watts)) {
      insert('power_curve', { activity_id: id, duration_s: Number(seconds), watts: value });
    }
  };

  const day = (date: string, row: Row) =>
    insert('daily_load', {
      local_date: date,
      load_points: 60,
      ride_count: 1,
      form: 0,
      is_warmup: 0,
      formula_version: 'test',
      computed_at: '2026-06-16',
      ...row,
    });

  return { database, ride, power, day };
}

describe('usualOf', () => {
  it('is the middle ride, between the lowest and the highest', () => {
    assert.deepEqual(usualOf([60, 50, 70, 40, 80]), { median: 60, low: 40, high: 80 });
  });

  it('takes five rides, so that one odd ride cannot be the usual one', () => {
    assert.equal(usualOf([1, 2, 3, 4]), null);
  });
});

describe('rideDetail', () => {
  it('has nothing for an id nobody has', () => {
    const { database, ride } = empty();
    ride(0);
    assert.equal(rideDetail(999, database), null);
    assert.equal(rideDetail(NaN, database), null);
  });

  it('keeps every column of the ride and the state of its file', () => {
    const { database, ride, power } = empty();
    power(ride(0, { calories: 640 }), { 300: 250 });
    const detail = rideDetail(RIDE, database)!;
    assert.equal(detail.activity.calories, 640);
    assert.equal(detail.fit?.status, 'parsed');
  });
});

describe('the usual ride', () => {
  it('is of the same type, in the year before, and never a later one', () => {
    const { database, ride } = empty();
    ride(0, { duration_s: 5000 });
    ride(1, { duration_s: 3000 });
    ride(30, { duration_s: 3100 });
    ride(90, { duration_s: 3200 });
    ride(200, { duration_s: 3300 });
    ride(365, { duration_s: 3400 });

    ride(2, { duration_s: 9999, activity_type: 'virtual_ride' });
    ride(366, { duration_s: 9999 });
    ride(0, { duration_s: 9999, start_time_local: `${DATE} 18:00:00` });
    ride(-1, { duration_s: 9999 });

    const detail = rideDetail(RIDE, database)!;
    assert.equal(detail.compared, 5);
    assert.deepEqual(detail.measures.time, {
      value: 5000,
      usual: { median: 3200, low: 3000, high: 3400 },
    });
  });

  it('needs five rides that have the figure, not five rides', () => {
    const { database, ride } = empty();
    ride(0);
    for (const days of [1, 2, 3, 4]) ride(days);
    ride(5, { elevation_gain_m: null });

    const { measures } = rideDetail(RIDE, database)!;
    assert.equal(measures.climb.usual, null);
    assert.notEqual(measures.time.usual, null);
  });

  it('takes a distance of zero as no distance, here and in the rides before', () => {
    const { database, ride } = empty();
    ride(0, { distance_m: 0 });
    for (const days of [1, 2, 3, 4, 5]) ride(days);
    ride(6, { distance_m: 0 });

    const { distance } = rideDetail(RIDE, database)!.measures;
    assert.equal(distance.value, null);
    assert.equal(distance.usual?.low, 30_000);
  });

  it('takes the load the model counts, the estimate over what Garmin made without a strap', () => {
    const { database, ride } = empty();
    ride(0, { avg_hr: null, activity_training_load: 22, estimated_load: 72 });
    assert.equal(rideDetail(RIDE, database)!.measures.load.value, 72);
  });

  it('takes a load that nothing measured as no load, here and in the rides before', () => {
    const { database, ride } = empty();
    ride(0, { avg_hr: null, activity_training_load: 4 });
    for (const days of [1, 2, 3, 4, 5]) ride(days);
    ride(6, { avg_hr: null, activity_training_load: 4 });

    const { load } = rideDetail(RIDE, database)!.measures;
    assert.equal(load.value, null);
    assert.equal(load.usual?.low, 60);
  });
});

describe('the zones of a ride', () => {
  it('are there only where time was recorded: five zeros are a ride without a strap', () => {
    const { database, ride } = empty();
    ride(0, {
      ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`hr_zone_${n}_s`, 0])),
      ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`power_zone_${n}_s`, n * 10])),
    });
    assert.deepEqual(rideDetail(RIDE, database)!.zones, {
      heartRate: null,
      power: { seconds: [10, 20, 30, 40, 50, 60, 70], zoneSeconds: 280 },
    });
  });
});

describe('the power of a ride', () => {
  /** Rides on two kinds of bike, each holding more for five minutes than the one before it. */
  const withEarlier = (count: number) => {
    const made = empty();
    made.power(made.ride(0), { 300: 262 });
    for (let i = 0; i < count; i++) {
      const activity_type = i % 2 === 0 ? 'road_biking' : 'virtual_ride';
      made.power(made.ride(i + 1, { activity_type }), { 300: 200 + 10 * i });
    }
    return made;
  };

  it('stands beside the best of the year before, on any kind of ride', () => {
    const { database, ride, power } = withEarlier(5);
    power(ride(366), { 300: 400 });
    power(ride(-1), { 300: 450 });
    power(ride(10), { 300: 500 }, 'pending');
    assert.deepEqual(rideDetail(RIDE, database)!.powerCurve, [
      { duration_s: 300, watts: 262, year_best: 240 },
    ]);
  });

  it('stands alone with fewer than five rides to hold it against', () => {
    const { database } = withEarlier(4);
    assert.equal(rideDetail(RIDE, database)!.powerCurve[0]?.year_best, null);
  });

  it('is left out while the file disagrees with Garmin', () => {
    const { database, ride, power } = empty();
    power(ride(0), { 300: 900 }, 'pending');
    assert.deepEqual(rideDetail(RIDE, database)!.powerCurve, []);
  });
});

describe('the day of a ride', () => {
  it('has fitness and fatigue before and after it, and how many rides it held', () => {
    const { database, ride, day } = empty();
    ride(0);
    day('2026-06-14', { fitness: 60, fatigue: 70, ride_count: 0 });
    day(DATE, { fitness: 61, fatigue: 75, ride_count: 2 });
    assert.deepEqual(rideDetail(RIDE, database)!.day, {
      rides: 2,
      before: { fitness: 60, fatigue: 70 },
      after: { fitness: 61, fatigue: 75 },
    });
  });

  it('is left out while the curve still settles, and with no day before it', () => {
    const { database, ride, day } = empty();
    ride(0);
    day(DATE, { fitness: 61, fatigue: 75 });
    assert.equal(rideDetail(RIDE, database)!.day, null);

    day('2026-06-14', { fitness: 60, fatigue: 70 });
    database.prepare('UPDATE daily_load SET is_warmup = 1').run();
    assert.equal(rideDetail(RIDE, database)!.day, null);
  });
});
