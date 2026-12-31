import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { biggestWeeks, loadSources, onYearBefore } from './trendsCopy';

const total = (hours: number, rides = 20) => ({
  hours,
  rides,
  km: hours * 25,
  elevation_m: 0,
  load_points: hours * 40,
});

describe('onYearBefore', () => {
  it('gives the change as a share, with its direction apart', () => {
    assert.deepEqual(onYearBefore(total(130), total(100), 'hours'), { value: 30, text: '30%' });
    assert.deepEqual(onYearBefore(total(70), total(100), 'hours'), { value: -30, text: '30%' });
    assert.deepEqual(onYearBefore(total(100.2), total(100), 'hours'), { value: 0, text: 'level' });
  });

  it('claims no share of a handful of rides, or of nothing', () => {
    assert.equal(onYearBefore(total(100), total(3, 4), 'hours'), null);
    assert.equal(onYearBefore(total(100), total(100), 'elevation_m'), null);
  });

  it('does not print a share that has stopped meaning anything', () => {
    assert.equal(onYearBefore(total(2000), total(100), 'hours')?.text, 'over 10×');
  });
});

describe('biggestWeeks', () => {
  it('has the longest first and no empty one', () => {
    const week = (week_start: string, hours: number) => ({
      week_start,
      ...total(hours, hours > 0 ? 3 : 0),
    });
    const rows = [week('2026-01-05', 4), week('2026-01-12', 0), week('2026-01-19', 9)];
    assert.deepEqual(
      biggestWeeks(rows, 5).map((w) => w.week_start),
      ['2026-01-19', '2026-01-05'],
    );
  });
});

describe('loadSources', () => {
  it('splits every ride into one of the three', () => {
    const type = (n: number, estimated: number, unmeasured: number) => ({
      activity_type: 'road_biking',
      n,
      powered: 0,
      estimated,
      unmeasured,
    });
    assert.deepEqual(loadSources([type(10, 2, 1), type(5, 0, 5)]), {
      total: 15,
      measured: 7,
      estimated: 2,
      unmeasured: 6,
    });
  });
});
