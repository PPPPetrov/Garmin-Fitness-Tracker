import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RideBest, SeasonRecords, SeasonReview, SeasonTotals } from '../api';
import {
  eddingtonLines,
  recordRows,
  seasonColumns,
  seasonFigures,
  seasonFinding,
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

describe('seasonFinding', () => {
  it('says when a season is the biggest of all', () => {
    assert.equal(seasonFinding(review()), 'Your biggest season yet: 50% more km than 2024.');
  });

  it('gives the difference alone when another season was bigger', () => {
    const smaller = review({ totals: totals(1500) });
    assert.equal(seasonFinding(smaller), '25% fewer km than 2024.');
  });

  it('says a season in progress is held against the same days', () => {
    const now = review({
      season: 2026,
      through: '2026-06-15',
      totals: totals(900),
      before: year(2025, 1000),
    });
    assert.equal(seasonFinding(now), '10% fewer km than 2025 by this day.');
  });

  it('drops the day on the last one of the year, when both sides are whole', () => {
    const last = review({ season: 2025, through: '2025-12-31' });
    assert.equal(seasonFinding(last), 'Your biggest season yet: 50% more km than 2024.');
  });

  it('calls a difference that rounds to nothing level', () => {
    const level = review({ totals: totals(2005), before: year(2024, 2000) });
    assert.equal(seasonFinding(level), 'Level with 2024 in km.');
  });

  it('claims nothing for a season with no other to be held against', () => {
    assert.equal(
      seasonFinding(review({ season: 2023, before: null, since: '2023-09-03' })),
      'Your first season on record, from 3 Sep.',
    );
    assert.equal(
      seasonFinding(review({ season: 2025, before: null, since: '2024-09-03' })),
      'No whole season before it to compare with.',
    );
    assert.equal(
      seasonFinding(
        review({ season: 2025, before: null, seasons: [year(2025, 3000), year(2023, 1000)] }),
      ),
      'No rides in 2024 to compare it with.',
    );
  });

  it('says when the year before had only started later', () => {
    const early = review({ season: 2026, through: '2026-03-01', before: null });
    assert.equal(seasonFinding(early), 'No rides in 2025 by this day to compare it with.');
    /* A history from January is a whole season, only not one with a ride this early in it. */
    assert.equal(
      seasonFinding({ ...early, since: '2025-01-20' }),
      'No rides in 2025 by this day to compare it with.',
    );
  });

  it('counts rides when either year has no distance', () => {
    const outdoors = review({ totals: totals(500, 80), before: year(2024, 0, 60) });
    assert.equal(seasonFinding(outdoors), '80 rides, against 60 in 2024.');
    const indoors = review({ totals: totals(0, 1), before: year(2024, 500, 60) });
    assert.equal(seasonFinding(indoors), '1 ride, against 60 in 2024.');
  });

  it('is not the biggest beside one just as big', () => {
    const equal = review({ seasons: [year(2025, 3000), year(2024, 2000), year(2023, 3000)] });
    assert.equal(seasonFinding(equal), '50% more km than 2024.');
  });

  it('says how far the whole history goes', () => {
    assert.equal(
      seasonFinding(review({ season: null, before: null, totals: totals(6900, 1234) })),
      '1,234 rides since 5 Jan 2023.',
    );
    assert.equal(
      seasonFinding(review({ season: null, before: null, totals: totals(30, 1) })),
      '1 ride since 5 Jan 2023.',
    );
  });
});

describe('seasonFigures', () => {
  it('puts the year before under each figure', () => {
    assert.deepEqual(
      seasonFigures(review()).map((f) => [f.title, f.figure, f.unit, f.before]),
      [
        ['Distance', '3,000', 'km', '2,000 in 2024'],
        ['Time', '200', 'h', '200 in 2024'],
        ['Climb', '30,000', 'm', '30,000 in 2024'],
        ['Rides', '100', null, '100 in 2024'],
      ],
    );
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
      seasonFigures(review({ before })).map((f) => f.before),
      [null, '200 in 2024', null, '100 in 2024'],
    );
  });

  it('gives a few hours with a decimal, so that one short ride is not none', () => {
    const early = review({
      totals: { ...totals(12, 1), hours: 0.4 },
      before: { ...year(2024, 20, 1), hours: 9.6 },
    });
    const time = seasonFigures(early).find((f) => f.title === 'Time')!;
    assert.deepEqual([time.figure, time.before], ['0.4', '9.6 in 2024']);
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
      meaning: '40 days of at least 40 km, up from 30 when 2026 began',
      next: '3 more days of 41 km or more make it 41',
      done: 38 / 41,
    });
  });

  it('says a season left it where it was', () => {
    assert.deepEqual(eddingtonLines({ number: 30, was: 30, next: null }, 2024), {
      meaning: '30 days of at least 30 km, the same as when 2024 began',
      next: null,
      done: null,
    });
  });

  it('keeps to the number without a season before, and counts one day as one', () => {
    assert.deepEqual(eddingtonLines({ number: 1, was: null, next: { km: 2, days: 1 } }, null), {
      meaning: '1 day of at least 1 km',
      next: '1 more day of 2 km or more makes it 2',
      done: 0.5,
    });
  });
});
