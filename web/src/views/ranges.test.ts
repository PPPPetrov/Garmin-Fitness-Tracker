import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Week } from '../api';
import { everyWeek, firstMonday, RANGES, totalOf, usualHours } from './ranges';

const [twelve, year, all] = RANGES;
const week = (week_start: string, hours: number): Week => ({
  week_start,
  rides: 1,
  hours,
  km: hours * 25,
  elevation_m: 100,
  load_points: 50,
});

describe('firstMonday', () => {
  it('counts this week as one of the range', () => {
    /* A Thursday: its week began on 28 December. */
    assert.equal(firstMonday(twelve, '2026-12-31'), '2026-10-12');
    assert.equal(firstMonday(year, '2026-12-31'), '2026-01-05');
    assert.equal(firstMonday(all, '2026-12-31'), null);
  });

  it('opens on the day itself when that is a Monday', () => {
    assert.equal(firstMonday(twelve, '2026-12-28'), '2026-10-12');
  });
});

describe('everyWeek', () => {
  it('fills in the weeks without a ride', () => {
    const weeks = everyWeek([week('2026-12-14', 5), week('2026-12-28', 3)], '2026-12-07', '2026-12-28');
    assert.deepEqual(
      weeks.map((w) => [w.week_start, w.hours]),
      [
        ['2026-12-07', 0],
        ['2026-12-14', 5],
        ['2026-12-21', 0],
        ['2026-12-28', 3],
      ],
    );
  });
});

describe('totalOf', () => {
  it('adds the weeks up, and nothing up to nothing', () => {
    const total = totalOf([week('2026-12-14', 5), week('2026-12-21', 3)]);
    assert.deepEqual([total.rides, total.hours, total.km], [2, 8, 200]);
    assert.equal(totalOf([]).hours, 0);
  });
});

describe('usualHours', () => {
  it('leaves out the week in progress and counts the empty ones', () => {
    const rows = [week('2026-12-07', 6), week('2026-12-21', 6), week('2026-12-28', 40)];
    assert.equal(usualHours(rows, '2026-12-28'), 4);
  });

  it('looks back 25 weeks and no further', () => {
    /* 25 weeks before 28 December is 6 July. */
    const rows = [week('2026-06-29', 500), week('2026-07-06', 25), week('2026-12-28', 1)];
    assert.equal(usualHours(rows, '2026-12-28'), 1);
  });

  it('has nothing usual in the first week of riding', () => {
    assert.equal(usualHours([week('2026-12-28', 3)], '2026-12-28'), null);
    assert.equal(usualHours([], '2026-12-28'), null);
  });
});
