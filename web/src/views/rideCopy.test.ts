import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RideDetail, RideRecord } from '../api';
import {
  comparedWith,
  dayNote,
  dayRows,
  effortRows,
  placeOnTrack,
  powerRows,
  rideFigures,
  rideWhen,
  tooFew,
  zoneKinds,
  zoneTime,
} from './rideCopy';

/** A road ride with every sensor on. */
const RECORD: RideRecord = {
  activity_id: 1,
  activity_name: 'Evening ride',
  activity_type: 'road_biking',
  local_date: '2026-12-12',
  start_time_local: '2026-12-12 18:05:00',
  distance_m: 30_000,
  duration_s: 4200,
  moving_duration_s: 4500,
  elevation_gain_m: 410,
  avg_power: 168.4,
  normalized_power: 191.2,
  max_power_20min: 210,
  ftp_at_ride: 237,
  intensity_factor: 0.8123,
  training_stress_score: 77.4,
  activity_training_load: 72,
  estimated_load: null,
  training_effect: 3.1,
  avg_hr: 136,
  max_hr: 171,
  avg_cadence: 84.2,
  location_name: 'London',
  calories: 640,
};

const DETAIL: RideDetail = {
  activity: RECORD,
  compared: 21,
  measures: {
    time: { value: 4200, usual: { median: 3480, low: 1320, high: 7800 } },
    distance: { value: 30_000, usual: { median: 40_100, low: 20_000, high: 80_000 } },
    climb: { value: 410, usual: null },
    load: { value: 72, usual: { median: 55, low: 10, high: 110 } },
  },
  zones: { heartRate: null, power: null },
  powerCurve: [],
  day: { rides: 1, before: { fitness: 60, fatigue: 70 }, after: { fitness: 61, fatigue: 75 } },
  fit: null,
};

const NOTHING = { value: null, usual: null };

describe('rideWhen', () => {
  it('says the day, the hour, the kind of ride and where', () => {
    const virtual = { ...RECORD, activity_type: 'virtual_ride' };
    assert.equal(rideWhen(virtual), 'Sat 12 Dec 2026, 18:05 · Virtual · London');
    assert.equal(rideWhen({ ...virtual, location_name: null }), 'Sat 12 Dec 2026, 18:05 · Virtual');
  });
});

describe('comparedWith', () => {
  it('says what the usual ride is taken from', () => {
    assert.equal(
      comparedWith('virtual_ride', 21),
      'Against your 21 virtual rides in the year before. The line goes from the lowest of them to the highest, the mark on it is the usual one, and the dot is this ride.',
    );
    assert.match(comparedWith('mountain_biking', 5), /^Against your 5 mountain rides/);
  });

  it('says why there is nothing usual', () => {
    assert.equal(
      comparedWith('virtual_ride', 4),
      'Only 4 virtual rides in the year before, too few to say what is usual.',
    );
    assert.equal(
      comparedWith('virtual_ride', 1),
      'Only 1 virtual ride in the year before, too few to say what is usual.',
    );
    assert.equal(
      comparedWith('virtual_ride', 0),
      'No virtual ride in the year before to compare it with.',
    );
  });

  it('says it beside the date only when there is nothing usual to draw', () => {
    assert.equal(tooFew('virtual_ride', 5), null);
    assert.equal(tooFew('virtual_ride', 4), 'Few virtual rides to compare');
    assert.equal(tooFew('virtual_ride', 0), 'No virtual rides to compare');
  });
});

describe('placeOnTrack', () => {
  it('puts the ride and the usual one between the lowest and the highest', () => {
    assert.deepEqual(placeOnTrack(70, { median: 60, low: 40, high: 80 }), { dot: 0.75, mark: 0.5 });
  });

  it('stretches the line to a ride outside all of them', () => {
    const usual = { median: 60, low: 40, high: 80 };
    assert.deepEqual(placeOnTrack(120, usual), { dot: 1, mark: 0.25 });
    assert.deepEqual(placeOnTrack(0, usual), { dot: 0, mark: 0.75 });
  });

  it('puts both in the middle when every ride is the same', () => {
    assert.deepEqual(placeOnTrack(50, { median: 50, low: 50, high: 50 }), { dot: 0.5, mark: 0.5 });
  });
});

describe('rideFigures', () => {
  it('has the four in order, each with its usual one', () => {
    const [time, distance, climb, load] = rideFigures(DETAIL);
    assert.deepEqual(time, {
      title: 'Time',
      figure: '1h 10m',
      unit: null,
      aside: null,
      usual: {
        text: 'usual 58m',
        label: 'Usual 58m, from 22m to 2h 10m',
        ...placeOnTrack(4200, { median: 3480, low: 1320, high: 7800 }),
      },
    });
    assert.deepEqual([distance?.title, distance?.figure, distance?.unit], ['Distance', '30.0', 'km']);
    assert.equal(distance?.usual?.text, 'usual 40.1');
    assert.deepEqual([climb?.title, climb?.figure, climb?.unit], ['Climb', '410', 'm']);
    assert.equal(climb?.usual, null);
    assert.deepEqual([load?.title, load?.figure, load?.aside], ['Load', '72', null]);
  });

  it('marks a load estimated from power, and says once what the mark is', () => {
    const activity = { ...RECORD, avg_hr: null, activity_training_load: 10, estimated_load: 72 };
    const load = rideFigures({ ...DETAIL, activity }).at(-1);
    assert.deepEqual([load?.figure, load?.aside], ['~72', '~ from power']);
  });

  it('leaves out what the ride does not have, and keeps a flat ride’s zero', () => {
    const { time } = DETAIL.measures;
    const bare = { time, distance: NOTHING, climb: NOTHING, load: NOTHING };
    assert.deepEqual(
      rideFigures({ ...DETAIL, measures: bare }).map((f) => f.title),
      ['Time'],
    );
    const flat = { ...DETAIL.measures, climb: { value: 0, usual: null } };
    assert.equal(rideFigures({ ...DETAIL, measures: flat })[2]?.figure, '0');
  });
});

describe('zoneKinds', () => {
  const zones = (zoneSeconds: number) => ({ seconds: [zoneSeconds], zoneSeconds });

  it('has the kinds with time in them, the one with more of it first', () => {
    assert.deepEqual(zoneKinds({ heartRate: zones(100), power: zones(200) }), ['power', 'heartRate']);
    assert.deepEqual(zoneKinds({ heartRate: zones(200), power: zones(200) }), ['heartRate', 'power']);
    assert.deepEqual(zoneKinds({ heartRate: null, power: zones(200) }), ['power']);
    assert.deepEqual(zoneKinds({ heartRate: null, power: null }), []);
  });
});

describe('zoneTime', () => {
  it('tells half a minute in a zone from none at all', () => {
    assert.equal(zoneTime(0), '0m');
    assert.equal(zoneTime(30), '<1m');
    assert.equal(zoneTime(60), '1m');
    assert.equal(zoneTime(4200), '1h 10m');
  });
});

describe('effortRows', () => {
  it('has every figure of a ride with every sensor', () => {
    assert.deepEqual(
      effortRows(RECORD).map((r) => [r.label, r.value, r.unit]),
      [
        ['Average power', '168', 'W'],
        ['Normalized power', '191', 'W'],
        ['FTP that day', '237', 'W'],
        ['Intensity', '0.81', null],
        ['TSS', '77', null],
        ['Average heart rate', '136', 'bpm'],
        ['Highest heart rate', '171', 'bpm'],
        ['Cadence', '84', 'rpm'],
        ['Average speed', '24.0', 'km/h'],
        ['Moving time', '1h 15m', null],
        ['Calories', '640', 'kcal'],
      ],
    );
  });

  it('does not mention heart rate on a ride without a strap', () => {
    const labels = effortRows({ ...RECORD, avg_hr: null, max_hr: null }).map((r) => r.label);
    assert.ok(labels.length > 0);
    assert.ok(labels.every((label) => !/heart rate/i.test(label)));
  });

  it('leaves out the zeros of a ride that recorded nothing', () => {
    const labels = effortRows({
      ...RECORD,
      distance_m: 0,
      moving_duration_s: 0,
      calories: 0,
      avg_cadence: 0,
    }).map((r) => r.label);
    for (const gone of ['Average speed', 'Moving time', 'Calories', 'Cadence']) {
      assert.ok(!labels.includes(gone), gone);
    }
  });
});

describe('powerRows', () => {
  const at300 = (watts: number, year_best: number | null) =>
    powerRows([{ duration_s: 300, watts, year_best }])[0];

  it('holds each duration against the best of the year before', () => {
    assert.deepEqual(at300(262, 278), {
      durationS: 300,
      watts: 262,
      share: 262 / 278,
      note: '94% of your best',
    });
  });

  it('never prints 100% under a best that still stands', () => {
    assert.equal(at300(277.9, 278)?.note, '99% of your best');
  });

  it('marks a ride that beat it', () => {
    assert.deepEqual(at300(280, 278), {
      durationS: 300,
      watts: 280,
      share: 1,
      note: 'Best in a year',
    });
  });

  it('stands alone with nothing to hold it against', () => {
    const row = at300(262, null);
    assert.deepEqual([row?.share, row?.note], [null, null]);
  });

  it('keeps the durations a rider talks about', () => {
    const curve = [1, 5, 15, 300, 5400].map((duration_s) => ({
      duration_s,
      watts: 200,
      year_best: null,
    }));
    assert.deepEqual(
      powerRows(curve).map((r) => r.durationS),
      [5, 300],
    );
  });
});

describe('the day of the ride', () => {
  it('prints a form that is the difference of the figures beside it', () => {
    assert.deepEqual(
      dayRows({
        rides: 1,
        before: { fitness: 61.24, fatigue: 70.13 },
        after: { fitness: 61.51, fatigue: 75.42 },
      }),
      [
        { label: 'Fitness', before: '61.2', after: '61.5' },
        { label: 'Fatigue', before: '70.1', after: '75.4' },
        { label: 'Form', before: '−8.9', after: '−13.9' },
      ],
    );
  });

  it('says so when it held more than one ride, or a ride with no load', () => {
    const two = { ...DETAIL, day: { ...DETAIL.day!, rides: 2 } };
    const noLoad = { ...DETAIL.measures, load: NOTHING };
    const rides = '2 rides that day, together';
    const load = 'This ride has no load, so it is not in here';

    assert.equal(dayNote(DETAIL), null);
    assert.equal(dayNote(two), rides);
    assert.equal(dayNote({ ...DETAIL, measures: noLoad }), load);
    assert.equal(dayNote({ ...two, measures: noLoad }), `${rides} · ${load}`);
  });
});
