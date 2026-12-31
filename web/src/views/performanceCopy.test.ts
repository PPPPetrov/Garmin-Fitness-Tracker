import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  efficiencyEmptyText,
  noEstimateReason,
  noFindingText,
  spanLabel,
  vo2maxReading,
} from './performanceCopy.js';

describe('noEstimateReason', () => {
  it('says there was no powered ride only when there was none', () => {
    assert.equal(noEstimateReason(0), 'No powered ride in the last 90 days');
  });

  it('says the efforts were too few to fit when rides exist but the fit does not', () => {
    assert.equal(noEstimateReason(3), 'Not enough hard efforts in the last 90 days to fit');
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
  it('says there are no powered rides only for a history without any', () => {
    assert.equal(noFindingText(false), 'No powered rides yet, so there is nothing to measure here.');
  });

  it('says nothing is current when powered rides exist but are old', () => {
    assert.equal(
      noFindingText(true),
      'No powered ride in the last 90 days, so there is nothing current to measure.',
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
