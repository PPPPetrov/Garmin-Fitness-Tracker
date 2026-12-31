import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openDatabase } from '../db/index.js';
import { estimateRideLoads, LOAD_SQL, UNMEASURED_LOAD_SQL } from './rideLoad.js';

interface Ride {
  date?: string;
  hr?: number | null;
  load?: number | null;
  tss?: number | null;
  np?: number | null;
  ftp?: number | null;
  secs?: number;
}

/** Ten rides with heart rate and power, worth two load points for each point of TSS. */
const CALIBRATION: Ride[] = Array.from({ length: 10 }, (_, i) => ({
  date: `2024-01-${String(i + 1).padStart(2, '0')}`,
  hr: 140,
  tss: 50 + i,
  load: 2 * (50 + i),
  np: 150,
  ftp: 200,
}));

function withRides(rides: Ride[]) {
  const database = openDatabase(':memory:');
  const insert = database.prepare(
    `INSERT INTO activity (activity_id, activity_type, start_time_local, local_date, duration_s, avg_hr,
                           activity_training_load, training_stress_score, normalized_power,
                           ftp_at_ride, imported_at)
     VALUES (?, 'road_biking', ? || ' 09:00:00', ?, ?, ?, ?, ?, ?, ?, '2024-01-01')`,
  );
  rides.forEach((r, i) => {
    const date = r.date ?? '2024-02-01';
    insert.run(
      i + 1, date, date, r.secs ?? 3600, r.hr ?? null, r.load ?? null, r.tss ?? null,
      r.np ?? null, r.ftp ?? null,
    );
  });
  return database;
}

/** The last ride inserted: what the model will use for it, and whether it is still unmeasured. */
function last(database: ReturnType<typeof withRides>) {
  return database
    .prepare(
      `SELECT ${LOAD_SQL} AS load, estimated_load IS NOT NULL AS estimated,
              ${UNMEASURED_LOAD_SQL} AS unmeasured
         FROM activity ORDER BY activity_id DESC LIMIT 1`,
    )
    .get() as { load: number; estimated: number; unmeasured: number };
}

function estimate(ride: Ride, calibration = CALIBRATION) {
  const database = withRides([...calibration, ride]);
  estimateRideLoads(database);
  return last(database);
}

describe('estimateRideLoads', () => {
  it('replaces the far too low figure of a strapless ride with one from its power', () => {
    assert.deepEqual(estimate({ load: 22, tss: 91, np: 187, ftp: 237 }), {
      load: 182,
      estimated: 1,
      unmeasured: 0,
    });
  });

  it('works TSS out from normalized power and the last known FTP when Garmin gave none', () => {
    // An hour at 100 W on an FTP of 200 is a TSS of 25.
    assert.equal(estimate({ np: 100 }).load, 50);
  });

  it('takes the FTP that held on the day, not a later one', () => {
    const later = { ...CALIBRATION[0], date: '2024-03-01', ftp: 400 };
    assert.equal(estimate({ np: 100 }, [...CALIBRATION, later]).load, 50);
  });

  it('is not thrown off by one odd ride in the calibration', () => {
    const odd = { ...CALIBRATION[0], load: 5000 };
    assert.equal(estimate({ tss: 60 }, [...CALIBRATION, odd]).load, 120);
  });

  it('leaves a ride without power unmeasured', () => {
    assert.deepEqual(estimate({ load: 4 }), { load: 4, estimated: 0, unmeasured: 1 });
  });

  it('leaves a ride unmeasured when no FTP was known yet', () => {
    assert.equal(estimate({ date: '2023-12-01', np: 100 }).unmeasured, 1);
  });

  it('estimates nothing until enough rides have both figures', () => {
    assert.equal(estimate({ tss: 60 }, CALIBRATION.slice(1)).estimated, 0);
  });

  it('never touches a ride Garmin measured', () => {
    assert.deepEqual(estimate({ hr: 140, load: 105, tss: 77 }), {
      load: 105,
      estimated: 0,
      unmeasured: 0,
    });
  });

  it('drops an estimate once Garmin has measured the ride', () => {
    const database = withRides([...CALIBRATION, { tss: 60 }]);
    estimateRideLoads(database);
    database
      .prepare('UPDATE activity SET avg_hr = 140, activity_training_load = 70 WHERE activity_id = 11')
      .run();
    estimateRideLoads(database);
    assert.deepEqual(last(database), { load: 70, estimated: 0, unmeasured: 0 });
  });
});
