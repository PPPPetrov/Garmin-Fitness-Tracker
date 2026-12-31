import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openDatabase } from '../db/index.js';
import { weeksInRange } from './weeks.js';

function withRides(...dates: string[]) {
  const database = openDatabase(':memory:');
  const insert = database.prepare(
    `INSERT INTO activity (activity_id, activity_type, start_time_local, local_date, duration_s,
                           distance_m, elevation_gain_m, avg_hr, activity_training_load, imported_at)
     VALUES (?, 'road_biking', ?, ?, 3600, 25000, 200, 140, 50, '2027-02-01')`,
  );
  dates.forEach((date, i) => insert.run(i + 1, `${date} 09:00:00`, date));
  return database;
}

describe('weeksInRange', () => {
  it('keeps the week around New Year in one piece', () => {
    const database = withRides('2026-12-30', '2027-01-02');
    assert.deepEqual(weeksInRange('2026-01-01', '2027-12-31', database), [
      {
        week_start: '2026-12-28',
        rides: 2,
        hours: 2,
        km: 50,
        elevation_m: 400,
        load_points: 100,
      },
    ]);
  });

  it('ends a week on Sunday and starts the next on Monday', () => {
    const database = withRides('2026-06-14', '2026-06-15');
    assert.deepEqual(
      weeksInRange('2026-01-01', '2026-12-31', database).map((w) => w.week_start),
      ['2026-06-08', '2026-06-15'],
    );
  });

  it('names a week by its Monday, whichever day the first ride or the range starts on', () => {
    const database = withRides('2026-06-16', '2026-06-18');
    const [week] = weeksInRange('2026-06-17', '2026-12-31', database);
    assert.equal(week!.week_start, '2026-06-15');
    assert.equal(week!.rides, 1);
  });

  it('leaves out a week without a ride', () => {
    const database = withRides('2026-06-01', '2026-06-15');
    assert.equal(weeksInRange('2026-01-01', '2026-12-31', database).length, 2);
  });
});
