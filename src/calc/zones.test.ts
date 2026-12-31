import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openDatabase } from '../db/index.js';
import { ZONE_COUNT, zonesInRange, zoneTotals, type ZoneRide } from './zones.js';

function ride(durationS: number | null, zones: (number | null)[]): ZoneRide {
  return { durationS, zones };
}

describe('zoneTotals', () => {
  it('sums each zone across the rides offered', () => {
    const totals = zoneTotals('heartRate', [
      ride(1000, [100, 200, 300, 40, 10]),
      ride(1000, [50, 100, 150, 20, 5]),
    ]);

    assert.deepEqual(totals.seconds, [150, 300, 450, 60, 15]);
    assert.equal(totals.zoneSeconds, 975);
    assert.equal(totals.rides, 2);
  });

  it('leaves out a ride missing a bucket rather than reading the gap as zero', () => {
    // A strapless ride has no zones at all. Counting it as five zeros would say the
    // rider spent that time in Z1, which is exactly the lie the load model avoids.
    const totals = zoneTotals('heartRate', [
      ride(1000, [100, 200, 300, 40, 10]),
      ride(3600, [null, null, null, null, null]),
      ride(1800, [10, 20, null, 5, 1]),
    ]);

    assert.deepEqual(totals.seconds, [100, 200, 300, 40, 10]);
    assert.equal(totals.rides, 1, 'only the complete ride counts');
    assert.equal(totals.ridesTotal, 3, 'but all three were offered');
  });

  it('leaves out a ride whose buckets are all zero, which is how Garmin sends a virtual ride without a strap', () => {
    const totals = zoneTotals('heartRate', [
      ride(1000, [100, 200, 300, 40, 10]),
      ride(1800, [0, 0, 0, 0, 0]),
    ]);

    assert.equal(totals.rides, 1);
    assert.equal(totals.ridesTotal, 2);
    assert.equal(totals.coverage, 0.65, 'and its time is not held against the rides that had zones');
  });

  it('measures coverage against only the rides that had zones', () => {
    // 650 zone seconds over the 1000-second ride that carried them. The 3600-second
    // ride without zones must not drag the ratio down; it is not evidence of anything.
    const totals = zoneTotals('heartRate', [
      ride(1000, [100, 200, 300, 40, 10]),
      ride(3600, [null, null, null, null, null]),
    ]);

    assert.equal(totals.coverage, 0.65);
  });

  it('reports no coverage when no ride carried zones, rather than zero', () => {
    const totals = zoneTotals('heartRate', [ride(3600, [null, null, null, null, null])]);

    assert.equal(totals.coverage, null);
    assert.equal(totals.zoneSeconds, 0);
    assert.deepEqual(totals.seconds, new Array(ZONE_COUNT.heartRate).fill(0));
  });

  it('reports no coverage when the rides that had zones had no duration', () => {
    const totals = zoneTotals('heartRate', [ride(null, [100, 200, 300, 40, 10])]);

    assert.equal(totals.coverage, null, 'a ratio needs a denominator');
    assert.equal(totals.zoneSeconds, 650, 'but the seconds are still real');
  });

  it('returns an empty set for no rides at all', () => {
    const totals = zoneTotals('heartRate', []);

    assert.equal(totals.rides, 0);
    assert.equal(totals.ridesTotal, 0);
    assert.equal(totals.coverage, null);
    assert.deepEqual(totals.seconds, new Array(ZONE_COUNT.heartRate).fill(0));
  });
});

describe('zonesInRange', () => {
  /** A mountain ride with a strap, a trainer ride without one, and a road ride with both. */
  const database = openDatabase(':memory:');
  const add = database.prepare(
    `INSERT INTO activity (activity_id, activity_type, start_time_local, local_date, duration_s,
       hr_zone_1_s, hr_zone_2_s, hr_zone_3_s, hr_zone_4_s, hr_zone_5_s,
       power_zone_1_s, power_zone_2_s, power_zone_3_s, power_zone_4_s, power_zone_5_s,
       power_zone_6_s, power_zone_7_s, imported_at)
     VALUES (?, ?, ?, ?, 1000, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-12-31')`,
  );
  const none = [null, null, null, null, null, null, null];
  add.run(1, 'mountain_biking', '2026-12-10 10:00:00', '2026-12-10', 100, 200, 300, 40, 10, ...none);
  add.run(2, 'virtual_ride', '2026-12-11 10:00:00', '2026-12-11', 0, 0, 0, 0, 0, 200, 500, 250, 50, 0, 0, 0);
  add.run(3, 'road_biking', '2026-12-01 10:00:00', '2026-12-01', 1, 2, 3, 4, 5, 10, 20, 30, 40, 50, 60, 70);

  it('reads heart rate and power apart, each from the rides that carried it', () => {
    const { heartRate, power } = zonesInRange('2026-12-08', '2026-12-14', database);

    assert.deepEqual(heartRate.period.seconds, [100, 200, 300, 40, 10]);
    assert.equal(heartRate.period.rides, 1);
    assert.deepEqual(power.period.seconds, [200, 500, 250, 50, 0, 0, 0]);
    assert.equal(power.period.rides, 1);
    assert.equal(power.period.ridesTotal, 2);
  });

  it('puts the span before beside each', () => {
    const { heartRate, power } = zonesInRange('2026-12-08', '2026-12-14', database);

    assert.equal(heartRate.previous.from, '2026-12-01');
    assert.deepEqual(heartRate.previous.seconds, [1, 2, 3, 4, 5]);
    assert.deepEqual(power.previous.seconds, [10, 20, 30, 40, 50, 60, 70]);
  });
});
