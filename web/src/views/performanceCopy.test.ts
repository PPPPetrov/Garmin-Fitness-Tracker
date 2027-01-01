import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  efficiencyEmptyText,
  noEstimateReason,
  noPowerFilesText,
  performanceParts,
  rampFlag,
  rampPlace,
  rampSeries,
  spanLabel,
  vo2maxReading,
} from './performanceCopy.js';

describe('noEstimateReason', () => {
  it('says there was no ride with power only when there was none', () => {
    assert.equal(noEstimateReason(0), 'No ride with power in the last 90 days');
  });

  it('says the efforts were too few when there were rides but no estimate', () => {
    assert.equal(noEstimateReason(3), 'Too few hard efforts in the last 90 days');
  });
});

describe('spanLabel', () => {
  it('names the months alone within this year', () => {
    assert.equal(spanLabel(['2026-09', '2026-11'], 2026), 'Sep–Nov');
  });

  it('gives the year once the months are not of this one', () => {
    assert.equal(spanLabel(['2026-09', '2026-11'], 2027), 'Sep–Nov 2026');
    assert.equal(spanLabel(['2026-11', '2027-01'], 2027), 'Nov 2026–Jan 2027');
  });
});

describe('efficiencyEmptyText', () => {
  it('says there are no rides when there are none', () => {
    assert.equal(
      efficiencyEmptyText({ month: '2026-10', median: null, rides: 0 }),
      'No road ride with power and heart rate yet.',
    );
  });

  it('points at the month in progress when its rides are the only ones', () => {
    assert.equal(
      efficiencyEmptyText({ month: '2026-10', median: 1.301, rides: 3 }),
      'No complete month yet. Oct so far: 1.30 from 3 rides.',
    );
  });
});

describe('noPowerFilesText', () => {
  it('asks for a sync only while none is running', () => {
    assert.equal(noPowerFilesText(false), 'No power files yet. Press Sync.');
    /* On a first run the screens open before the power files are in, and Sync cannot be pressed. */
    assert.equal(noPowerFilesText(true), 'The power files are still coming in.');
  });
});

describe('performanceParts', () => {
  it('leaves out what needs a power meter for a rider without one, and says so', () => {
    assert.deepEqual(performanceParts({ poweredRides: 0, efficiencyRides: 0 }), {
      power: false,
      efficiency: false,
      note: 'Critical power, best power and efficiency need a power meter.',
    });
  });

  it('leaves out only efficiency when no road ride has both power and heart rate', () => {
    assert.deepEqual(performanceParts({ poweredRides: 12, efficiencyRides: 0 }), {
      power: true,
      efficiency: false,
      note: 'Efficiency needs road rides with both power and heart rate.',
    });
  });

  it('shows everything, with nothing to explain, once there are rides for it', () => {
    assert.deepEqual(performanceParts({ poweredRides: 12, efficiencyRides: 3 }), {
      power: true,
      efficiency: true,
      note: null,
    });
  });
});

describe('rampSeries', () => {
  const day = (fitness: number, is_warmup = 0) => ({ fitness, is_warmup });

  it('is the change over the seven days before each day', () => {
    const days = [10, 11, 12, 13, 14, 15, 16, 20, 21].map((f) => day(f));
    assert.deepEqual(rampSeries(days).slice(6), [null, 10, 10]);
  });

  it('has none against a day of the warm-up', () => {
    const days = [day(10, 1), ...[11, 12, 13, 14, 15, 16, 20, 21].map((f) => day(f))];
    assert.deepEqual(rampSeries(days).slice(7), [null, 10]);
  });
});

describe('rampPlace and rampFlag', () => {
  it('reads a rise by its speed and a fall by its steepness', () => {
    assert.equal(rampPlace({ perWeek: 1.4, percentile: 62, percentAbove: 37 }), 'faster than 62% of weeks');
    assert.equal(rampPlace({ perWeek: -2, percentile: 20, percentAbove: 79 }), 'steeper than 79% of weeks');
  });

  it('marks only a rise faster than nine weeks in ten', () => {
    assert.equal(rampFlag({ perWeek: 6, percentile: 90 }), 'Fast');
    assert.equal(rampFlag({ perWeek: 6, percentile: 89 }), undefined);
    assert.equal(rampFlag({ perWeek: -0.1, percentile: 95 }), undefined);
  });
});

describe('vo2maxReading', () => {
  const month = (name: string, median: number | null) => ({ month: name, median, days: 3 });

  it('gives the latest month and its change on the one before', () => {
    assert.deepEqual(vo2maxReading([month('2026-04', 40), month('2026-05', 42)]), {
      figure: '42.0',
      month: 'May 2026',
      change: { value: 2, text: '2.0', tone: 'good', on: 'on Apr' },
      label: 'VO2 max by month: Apr 2026 40.0, May 2026 42.0',
    });
    assert.deepEqual(vo2maxReading([month('2026-04', 42), month('2026-05', 40)])!.change, {
      value: -2,
      text: '2.0',
      tone: 'bad',
      on: 'on Apr',
    });
  });

  it('says a month is level with the one before', () => {
    assert.deepEqual(vo2maxReading([month('2026-04', 40), month('2026-05', 40)])!.change, {
      value: 0,
      text: 'level',
      tone: 'even',
      on: 'with Apr',
    });
  });

  it('always gives one decimal, and a change that matches the two figures', () => {
    const reading = vo2maxReading([month('2026-04', 41.1), month('2026-05', 40.5)])!;
    assert.equal(reading.figure, '40.5');
    assert.deepEqual(reading.change, { value: -0.6, text: '0.6', tone: 'bad', on: 'on Apr' });
  });

  it('compares over a winter without values, and names the year of the month before it', () => {
    const reading = vo2maxReading([
      month('2026-10', 42),
      month('2026-11', null),
      month('2026-12', null),
      month('2027-01', null),
      month('2027-02', 41),
    ])!;
    assert.equal(reading.month, 'Feb 2027');
    assert.deepEqual(reading.change, { value: -1, text: '1.0', tone: 'bad', on: 'on Oct 2026' });
    assert.equal(reading.label, 'VO2 max by month: Oct 2026 42.0, Feb 2027 41.0');
  });

  it('has no change with one month, and nothing with none', () => {
    assert.equal(vo2maxReading([month('2026-04', 40)])!.change, null);
    assert.equal(vo2maxReading([]), null);
  });
});
