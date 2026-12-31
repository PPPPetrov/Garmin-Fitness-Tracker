import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  efficiencyEmptyText,
  noEstimateReason,
  noFindingText,
  noPowerFilesText,
  noPowerFinding,
  noSeasonPowerText,
  performanceParts,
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

describe('noFindingText', () => {
  it('does not call a ride old when its power file has yet to come down', () => {
    assert.equal(
      noFindingText(false, 0),
      'Your rides have power, but their power files are not here yet.',
    );
  });

  it('says nothing is current when powered rides exist but are old', () => {
    assert.equal(
      noFindingText(true, 0),
      'No ride with power in the last 90 days, so there is nothing current to measure.',
    );
  });

  it('does not deny the rides of somebody who has only ridden easy', () => {
    assert.equal(
      noFindingText(true, 6),
      'Critical power needs a few hard efforts, and the last 90 days hold too few of them.',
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

describe('noSeasonPowerText', () => {
  it('does not ask for a sync when the files are here and only the season is young', () => {
    assert.equal(
      noSeasonPowerText({ filesRead: true, syncing: false, year: 2027 }),
      'No ride with power by this day in 2027 or 2026.',
    );
  });

  it('says what the other cards say while there are no files at all', () => {
    for (const syncing of [true, false]) {
      assert.equal(
        noSeasonPowerText({ filesRead: false, syncing, year: 2027 }),
        noPowerFilesText(syncing),
      );
    }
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

describe('noPowerFinding', () => {
  it('says which way fitness is moving, to the figure on the card', () => {
    assert.equal(noPowerFinding(1.38), 'Fitness is up 1.4 a week.');
    assert.equal(noPowerFinding(-0.4), 'Fitness is down 0.4 a week.');
    assert.equal(noPowerFinding(0.04), 'Fitness is level.');
    assert.equal(noPowerFinding(-0.04), 'Fitness is level.');
  });

  it('asks for more riding while there is no rate yet', () => {
    assert.equal(
      noPowerFinding(null),
      'A few more weeks of riding will show how fast your fitness moves.',
    );
  });
});

describe('vo2maxReading', () => {
  const month = (name: string, median: number | null) => ({ month: name, median, rides: 3 });

  it('gives the latest month and its change on the one before', () => {
    assert.deepEqual(vo2maxReading([month('2026-04', 40), month('2026-05', 42)]), {
      figure: '42',
      month: 'May 2026',
      change: { value: 2, text: '2', tone: 'good', on: 'on Apr' },
      label: 'VO2 max by month: Apr 2026 40, May 2026 42',
    });
    assert.deepEqual(vo2maxReading([month('2026-04', 42), month('2026-05', 40)])!.change, {
      value: -2,
      text: '2',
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

  it('gives a decimal only to a median that falls between two values', () => {
    const reading = vo2maxReading([month('2026-04', 40), month('2026-05', 41.5)])!;
    assert.deepEqual([reading.figure, reading.change!.text], ['41.5', '1.5']);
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
    assert.deepEqual(reading.change, { value: -1, text: '1', tone: 'bad', on: 'on Oct 2026' });
    assert.equal(reading.label, 'VO2 max by month: Oct 2026 42, Feb 2027 41');
  });

  it('has no change with one month, and nothing with none', () => {
    assert.equal(vo2maxReading([month('2026-04', 40)])!.change, null);
    assert.equal(vo2maxReading([]), null);
  });
});
