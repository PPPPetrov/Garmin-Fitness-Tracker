import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RideBest, SeasonRecords, SeasonReview, SeasonTotals } from '../api';
import {
  eddingtonLines,
  recordRows,
  seasonColumns,
  seasonFact,
  seasonFigures,
  seasonTitle,
  weekSpan,
} from './seasonCopy';

const totals = (km: number, rides = 100) => ({ rides, hours: 200, km, elevation_m: 30_000 });
const year = (y: number, km: number, rides = 100): SeasonTotals => ({ year: y, ...totals(km, rides) });

function review(over: Partial<SeasonReview> = {}): SeasonReview {
  return {
    season: 2025,
    through: null,
    since: '2023-01-05',
    seasons: [year(2026, 900), year(2025, 3000), year(2024, 2000), year(2023, 1000)],
    totals: totals(3000),
    before: year(2024, 2000),
    months: Array.from({ length: 12 }, () => ({ hours: 10, before: 5 })),
    records: [],
    eddington: { number: 40, was: 30, next: null },
    ...over,
  };
}

describe('seasonTitle', () => {
  it('names the year or the whole history', () => {
    assert.equal(seasonTitle(2025), 'Season 2025');
    assert.equal(seasonTitle(null), 'All time');
  });
});

describe('seasonFact', () => {
  it('says when a season is the biggest of all, and nothing when another was as big', () => {
    assert.equal(seasonFact(review()), 'Biggest season yet');
    assert.equal(seasonFact(review({ totals: totals(1500) })), null);
    const equal = review({ seasons: [year(2025, 3000), year(2024, 2000), year(2023, 3000)] });
    assert.equal(seasonFact(equal), null);
  });

  it('calls no season the biggest while either year has no distance', () => {
    assert.equal(seasonFact(review({ before: year(2024, 0, 60) })), null);
    assert.equal(seasonFact(review({ totals: totals(0, 1) })), null);
  });

  it('says why a season is held against nothing', () => {
    assert.equal(
      seasonFact(review({ season: 2023, before: null, since: '2023-09-03' })),
      'First on record, from 3 Sep',
    );
    assert.equal(
      seasonFact(review({ season: 2025, before: null, since: '2024-09-03' })),
      'No whole season before it',
    );
    assert.equal(
      seasonFact(
        review({ season: 2025, before: null, seasons: [year(2025, 3000), year(2023, 1000)] }),
      ),
      'No rides in 2024',
    );
  });

  it('says when the year before had only started later', () => {
    const early = review({ season: 2026, through: '2026-03-01', before: null });
    assert.equal(seasonFact(early), 'No rides in 2025 by this day');
    /* A history from January is a whole season, only not one with a ride this early in it. */
    assert.equal(seasonFact({ ...early, since: '2025-01-20' }), 'No rides in 2025 by this day');
  });

  it('says how far the whole history goes', () => {
    assert.equal(seasonFact(review({ season: null, before: null })), 'Since 5 Jan 2023');
  });
});

describe('seasonFigures', () => {
  it('holds each figure against the year before', () => {
    assert.deepEqual(
      seasonFigures(review()).map((f) => [f.title, f.figure, f.unit, f.before]),
      [
        ['Distance', '3,000', 'km', { change: 1000, text: '50%', on: 'on 2024' }],
        ['Time', '200', 'h', { change: 0, text: 'level', on: 'with 2024' }],
        ['Climb', '30,000', 'm', { change: 0, text: 'level', on: 'with 2024' }],
        ['Rides', '100', null, { change: 0, text: 'level', on: 'with 2024' }],
      ],
    );
  });

  it('says a season in progress is held against the same days, but not on its last one', () => {
    const now = { season: 2026, totals: totals(900), before: year(2025, 1000) };
    const distance = (through: string) => seasonFigures(review({ ...now, through }))[0]?.before;
    assert.deepEqual(distance('2026-06-15'), {
      change: -100,
      text: '10%',
      on: 'on 2025 by this day',
    });
    assert.equal(distance('2026-12-31')?.on, 'on 2025');
  });

  it('leaves out what was not measured, and the comparison there is none for', () => {
    const indoors = review({ totals: { ...totals(0), elevation_m: 0 }, before: null });
    assert.deepEqual(
      seasonFigures(indoors).map((f) => [f.title, f.before]),
      [['Time', null], ['Rides', null]],
    );
  });

  it('holds nothing against a year that never measured it', () => {
    const before = { ...year(2024, 0), elevation_m: 0 };
    assert.deepEqual(
      seasonFigures(review({ before })).map((f) => f.before?.on),
      [undefined, 'with 2024', undefined, 'with 2024'],
    );
  });

  it('gives a few hours with a decimal, so that one short ride is not none', () => {
    const early = review({
      totals: { ...totals(12, 1), hours: 0.4 },
      before: { ...year(2024, 20, 1), hours: 9.6 },
    });
    const time = seasonFigures(early).find((f) => f.title === 'Time')!;
    /* And no percentage of a single ride. */
    assert.equal(time.figure, '0.4');
    assert.deepEqual(time.before, { change: 0, text: '9.6', on: 'in 2024' });
  });
});

describe('seasonColumns', () => {
  it('draws twelve months in front of the year before', () => {
    const { title, name, labels, values, behind } = seasonColumns(review());
    assert.equal(title, 'Hours by month');
    assert.equal(name, '2025');
    assert.equal(labels[0], 'Jan');
    assert.equal(labels.length, 12);
    assert.deepEqual(values, Array(12).fill(10));
    assert.deepEqual(behind, { name: '2024', values: Array(12).fill(5) });
    assert.equal(seasonColumns(review()).current, undefined);
  });

  it('draws no column for a month still to come', () => {
    const { values } = seasonColumns(review({ through: '2025-03-10' }));
    assert.deepEqual(values.slice(0, 4), [10, 10, 10, null]);
  });

  it('keeps the year before behind while it has no ride by this day to compare with', () => {
    const early = review({ season: 2026, through: '2026-01-04', before: null });
    assert.deepEqual(seasonColumns(early).behind, { name: '2025', values: Array(12).fill(5) });
  });

  it('shortens months to a letter and years to two figures', () => {
    assert.deepEqual(seasonColumns(review()).short.slice(0, 3), ['J', 'F', 'M']);
    const all = seasonColumns(review({ season: null, months: null, before: null }));
    assert.deepEqual(all.short, ["'23", "'24", "'25", "'26"]);
  });

  it('has nothing behind when there is no year to compare with', () => {
    const months = Array.from({ length: 12 }, () => ({ hours: 10, before: null }));
    assert.equal(seasonColumns(review({ before: null, months })).behind, null);
  });

  it('draws the whole history by year, oldest first', () => {
    const all = seasonColumns(review({ season: null, months: null, before: null }));
    assert.equal(all.title, 'Hours by year');
    assert.deepEqual(all.labels, ['2023', '2024', '2025', '2026']);
    assert.equal(all.behind, null);
  });
});

describe('weekSpan', () => {
  it('names each month and year once', () => {
    assert.equal(weekSpan('2025-07-07', false), '7–13 Jul');
    assert.equal(weekSpan('2025-07-28', false), '28 Jul – 3 Aug');
    assert.equal(weekSpan('2025-07-07', true), '7–13 Jul 2025');
    assert.equal(weekSpan('2025-07-28', true), '28 Jul – 3 Aug 2025');
  });

  it('names both years over New Year', () => {
    assert.equal(weekSpan('2025-12-29', false), '29 Dec 2025 – 4 Jan 2026');
    assert.equal(weekSpan('2025-12-29', true), '29 Dec 2025 – 4 Jan 2026');
  });
});

describe('recordRows', () => {
  const best = (value: number, id: number): RideBest => ({
    activity_id: id,
    activity_name: 'Zwift - Hill loop',
    activity_type: 'road_biking',
    local_date: '2025-05-04',
    value,
  });
  const records: SeasonRecords = {
    type: null,
    distance: best(101_250, 1),
    time: best(18_000, 2),
    climb: best(1500, 3),
    week: { week_start: '2025-07-07', rides: 4, hours: 12.5 },
  };

  it('gives each record its figure, its day and its ride', () => {
    assert.deepEqual(recordRows(records, false), [
      { label: 'Longest ride', figure: '101.3', unit: 'km', note: '4 May · Hill loop', rideId: 1 },
      { label: 'Longest time', figure: '5h 00m', unit: null, note: '4 May · Hill loop', rideId: 2 },
      { label: 'Biggest climb', figure: '1,500', unit: 'm', note: '4 May · Hill loop', rideId: 3 },
      { label: 'Best week', figure: '12.5', unit: 'h', note: '7–13 Jul · 4 rides', rideId: null },
    ]);
  });

  it('gives the year where records of several stand together', () => {
    assert.deepEqual(
      recordRows(records, true).map((r) => r.note),
      [...Array(3).fill('4 May 2025 · Hill loop'), '7–13 Jul 2025 · 4 rides'],
    );
  });

  it('leaves out a record nothing was measured for, and names a nameless ride by its type', () => {
    const bare: SeasonRecords = {
      type: null,
      distance: null,
      time: { ...best(3600, 4), activity_name: null },
      climb: null,
      week: { week_start: '2025-07-07', rides: 1, hours: 1 },
    };
    assert.deepEqual(
      recordRows(bare, false).map((r) => [r.label, r.note]),
      [['Longest time', '4 May · Road'], ['Best week', '7–13 Jul · 1 ride']],
    );
  });
});

describe('eddingtonLines', () => {
  it('says what the number means and what the next one takes', () => {
    assert.deepEqual(eddingtonLines({ number: 40, was: 30, next: { km: 41, days: 3 } }, 2026), {
      meaning: '40 days of 40 km or more · 30 when 2026 began',
      next: '3 more days of 41 km to reach 41',
      done: 38 / 41,
    });
  });

  it('says a season left it where it was', () => {
    assert.deepEqual(eddingtonLines({ number: 30, was: 30, next: null }, 2024), {
      meaning: '30 days of 30 km or more · 30 when 2024 began',
      next: null,
      done: null,
    });
  });

  it('keeps to the number without a season before, and counts one day as one', () => {
    assert.deepEqual(eddingtonLines({ number: 1, was: null, next: { km: 2, days: 1 } }, null), {
      meaning: '1 day of 1 km or more',
      next: '1 more day of 2 km to reach 2',
      done: 0.5,
    });
  });
});
