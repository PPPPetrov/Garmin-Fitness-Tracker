import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FormBand, Season } from '../api';
import {
  dayRank,
  formStep,
  freshness,
  isStale,
  noFormText,
  noRidesNote,
  overviewHeadline,
  seasonNote,
  seasonPair,
} from './overviewCopy';

const TODAY = '2026-12-31';
const base = {
  fitness: 73,
  change: 33,
  form: 40,
  step: 'Much fresher than usual',
  syncedOn: TODAY,
  recent: { rides: 20, unmeasured: 2 },
  otherSports: 0,
  today: TODAY,
};

describe('isStale', () => {
  it('allows a day without a sync, and no more', () => {
    assert.equal(isStale('2026-12-31', TODAY), false);
    assert.equal(isStale('2026-12-30', TODAY), false);
    assert.equal(isStale('2026-12-29', TODAY), true);
  });

  it('has nothing to call old before the first sync', () => {
    assert.equal(isStale(null, TODAY), false);
  });
});

describe('freshness', () => {
  const synced = {
    syncing: false,
    progress: null,
    key: 'ok' as const,
    syncedOn: TODAY,
    lastSync: { finished_at: '2026-12-31T09:20:00Z', status: 'ok' },
  };

  it('says when the last sync finished', () => {
    assert.match(freshness(synced, TODAY).text, /^Synced /);
    assert.equal(freshness(synced, TODAY).warn, false);
  });

  it('does not call it synced while the power files are still coming', () => {
    assert.deepEqual(freshness({ ...synced, syncing: true }, TODAY), { text: 'Syncing…', warn: false });
  });

  it('does not pass a failed sync off as a finished one', () => {
    const failed = { ...synced, lastSync: { ...synced.lastSync, status: 'failed' } };
    assert.deepEqual(freshness(failed, TODAY), { text: 'Last sync failed', warn: true });
  });

  it('names the day the data stops when the last sync never finished', () => {
    /* The server stopped in the middle of it, or the command line is still running one. */
    const cutOff = { ...synced, lastSync: { finished_at: null, status: 'running' } };
    assert.match(freshness(cutOff, TODAY).text, /^Data to 31 Dec/);
    assert.equal(freshness(cutOff, TODAY).warn, true);
    assert.equal(freshness({ ...cutOff, syncedOn: null }, TODAY).text, 'Never synced');
  });

  it('names the day the data stops when it is old', () => {
    const old = freshness({ ...synced, syncedOn: '2026-10-22' }, TODAY);
    assert.match(old.text, /^Data to 22 Oct/);
    assert.equal(old.warn, true);
  });

  it('says so before the first sync', () => {
    const never = { ...synced, syncedOn: null, lastSync: null };
    assert.deepEqual(freshness(never, TODAY), { text: 'Never synced', warn: false });
    assert.equal(freshness({ ...never, key: 'missing' }, TODAY).text, 'Not connected');
  });

  it('counts a long sync, and does not flash a count for a short one', () => {
    const at = (step: 'list' | 'rides' | 'files', done: number, total: number | null) =>
      freshness({ ...synced, syncing: true, progress: { step, done, total, waitSeconds: null } }, TODAY)
        .text;
    assert.equal(at('rides', 142, 423), '142 of 423 rides');
    assert.equal(at('files', 12, 60), 'Power files 12 of 60');
    assert.equal(at('rides', 0, 1), 'Syncing…');
    assert.equal(at('list', 50, null), 'Syncing…');
  });

  it('says when Garmin has stopped taking the key', () => {
    assert.deepEqual(freshness({ ...synced, key: 'refused' }, TODAY), {
      text: 'Garmin key expired',
      warn: true,
    });
  });

  it('does not ask for a key where rides are only looked at', () => {
    assert.match(freshness({ ...synced, key: 'missing' }, TODAY).text, /^Synced /);
  });
});

describe('overviewHeadline', () => {
  it('leads with fitness against last year', () => {
    assert.deepEqual(overviewHeadline(base), {
      title: 'Fitness 73, up 33 on last year',
      detail: 'Much fresher than usual. Form +40.',
    });
    assert.equal(overviewHeadline({ ...base, change: -5 }).title, 'Fitness 73, down 5 on last year');
    assert.equal(overviewHeadline({ ...base, change: 0 }).title, 'Fitness 73, level with last year');
    assert.equal(overviewHeadline({ ...base, change: null }).title, 'Fitness 73');
  });

  it('says the figures rest on assumed rest when the data is old', () => {
    assert.deepEqual(
      overviewHeadline({ ...base, fitness: 14, form: 14, syncedOn: '2026-10-22' }),
      {
        title: 'No sync for 70 days',
        detail:
          'Fitness 14 and form +14 count every day since 22 Oct as rest. Sync to bring in your rides.',
      },
    );
  });

  it('asks for a sync when there is nothing yet', () => {
    assert.deepEqual(overviewHeadline({ ...base, fitness: null }), {
      title: 'No rides yet',
      detail: 'Run a sync to bring in your Garmin history.',
    });
  });

  it('does not ask for a sync that has already brought in only other sports', () => {
    const only = (otherSports: number) => overviewHeadline({ ...base, fitness: null, otherSports });
    assert.deepEqual(only(48), {
      title: 'No cycling yet',
      detail: 'Garmin sent 48 activities of other sports. This app counts only cycling.',
    });
    assert.equal(
      only(1).detail,
      'Garmin sent 1 activity of another sport. This app counts only cycling.',
    );
  });

  it('gives the figure alone while there is no usual to hold it against', () => {
    assert.equal(overviewHeadline({ ...base, step: null }).detail, 'Form +40.');
  });
});

describe('formStep', () => {
  const step = (band: FormBand, measuredDays = 400) => formStep({ band, measuredDays });

  it('says form as one of five steps', () => {
    assert.deepEqual(
      (['freshest', 'fresh', 'typical', 'tired', 'buried'] as const).map((band) => step(band)),
      [
        'Much fresher than usual',
        'Fresher than usual',
        'About as tired as usual',
        'More tired than usual',
        'Much more tired than usual',
      ],
    );
  });

  it('does not say what is usual from less than four weeks of days', () => {
    /* The first of them has none below it, which reads as the lowest fifth. */
    assert.equal(step('buried', 1), null);
    assert.equal(step('typical', 27), null);
    assert.equal(step('typical', 28), 'About as tired as usual');
    assert.equal(formStep(null), null);
  });
});

describe('noFormText', () => {
  it('waits for the first six weeks only once there is a ride to count them from', () => {
    assert.equal(noFormText(true), 'The first six weeks are still settling.');
    assert.equal(noFormText(false), 'No rides yet.');
  });
});

describe('dayRank', () => {
  const day = (rank: number, form: number, streak = 3) =>
    dayRank({ rank, form, streak, measuredDays: 1430 });

  it('names the rank at either end, where it says more than a percentage', () => {
    assert.equal(day(5, 40), 'The 5th freshest day in 1,430, and the 3rd day running above zero.');
    assert.equal(day(1426, -40), 'The 5th most tired day in 1,430, and the 3rd day running below zero.');
  });

  it('does not count the very first', () => {
    assert.match(day(1, 40), /^The freshest day in 1,430,/);
    assert.match(day(1430, -40), /^The most tired day in 1,430,/);
  });

  it('leaves the rank out in between', () => {
    assert.equal(day(700, -3, 12), 'The 12th day running below zero.');
    assert.equal(day(700, 0, 21), 'The 21st day running above zero.');
  });
});

describe('seasonPair', () => {
  const season = (year: number, km: number): Season => ({
    year,
    km,
    rides: 1,
    hours: 1,
    elevation_m: 1,
    load_points: 1,
  });

  it('pairs this year with the last', () => {
    const { now, before } = seasonPair([season(2026, 8054), season(2025, 4946)], 2026);
    assert.equal(now.km, 8054);
    assert.equal(before?.km, 4946);
  });

  it('starts a new year at zero instead of showing the old one as current', () => {
    const { now, before } = seasonPair([season(2026, 8054)], 2027);
    assert.equal(now.year, 2027);
    assert.equal(now.km, 0);
    assert.equal(before?.km, 8054);
  });

  it('says how the year stands against the last one', () => {
    const note = (km: number) =>
      seasonNote(seasonPair([season(2026, km), season(2025, 1000)], 2026), '2025-01-02');
    assert.equal(note(1200), '200 more than 2025 by this day');
    assert.equal(note(800), '200 fewer than 2025 by this day');
    assert.equal(note(1000), 'Level with 2025 by this day');
  });

  it('calls a season the first only when it is', () => {
    const early = seasonPair([], 2027);
    assert.equal(seasonNote(early, '2022-10-12'), 'No ride by this day in 2026');
    assert.equal(seasonNote(early, '2027-01-01'), 'Your first season on record');
    assert.equal(seasonNote(early, null), 'No rides yet');
  });

  it('has nothing to compare a first season with', () => {
    assert.equal(seasonPair([season(2022, 71)], 2022).before, null);
  });
});

describe('noRidesNote', () => {
  it('claims an empty week only when the week was synced', () => {
    assert.equal(noRidesNote('2026-12-30', '2026-12-28'), 'No rides since Monday');
    assert.equal(noRidesNote('2026-10-22', '2026-12-28'), 'Not synced since 22 Oct');
    assert.equal(noRidesNote(null, '2026-12-28'), 'No rides since Monday');
  });
});

describe('overviewHeadline with rides the model cannot measure', () => {
  const blind = (rides: number, unmeasured: number) =>
    overviewHeadline({ ...base, fitness: 16, change: -24, form: 12, recent: { rides, unmeasured } });

  it('does not call a drop in fitness what is a gap in the measuring', () => {
    assert.deepEqual(blind(36, 34), {
      title: '34 of your last 36 rides are not measured',
      detail:
        'Their training load could not be worked out, so fitness 16 and form +12 leave out most of their work.',
    });
  });

  it('does not count when it is every one of them', () => {
    assert.equal(blind(33, 33).title, 'Your last 33 rides are not measured');
  });

  it('keeps the usual finding while most of the riding is measured', () => {
    assert.equal(blind(20, 9).title, 'Fitness 16, down 24 on last year');
    assert.equal(blind(20, 10).title, '10 of your last 20 rides are not measured');
  });

  it('needs more than a ride or two to say so', () => {
    assert.equal(blind(2, 2).title, 'Fitness 16, down 24 on last year');
    assert.equal(blind(0, 0).title, 'Fitness 16, down 24 on last year');
  });

  it('still puts a missing sync first', () => {
    const { title } = overviewHeadline({
      ...base,
      syncedOn: '2026-10-22',
      recent: { rides: 36, unmeasured: 34 },
    });
    assert.equal(title, 'No sync for 70 days');
  });
});
