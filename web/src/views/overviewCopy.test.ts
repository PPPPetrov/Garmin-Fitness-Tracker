import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FormBand, Season } from '../api';
import {
  dayRank,
  formStep,
  freshness,
  isStale,
  noRidesNote,
  nothingYet,
  overviewNotice,
  seasonBase,
  seasonPair,
} from './overviewCopy';

const TODAY = '2026-12-31';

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

describe('nothingYet', () => {
  it('asks for a sync when there is nothing yet', () => {
    assert.deepEqual(nothingYet(0), {
      title: 'No rides yet',
      detail: 'Run a sync to bring in your Garmin history.',
    });
  });

  it('does not ask for a sync that has already brought in only other sports', () => {
    assert.deepEqual(nothingYet(48), {
      title: 'No cycling yet',
      detail: 'Garmin sent 48 activities of other sports. This app counts only cycling.',
    });
    assert.equal(
      nothingYet(1).detail,
      'Garmin sent 1 activity of another sport. This app counts only cycling.',
    );
  });
});

describe('overviewNotice', () => {
  const blind = (rides: number, unmeasured: number, syncedOn = TODAY) =>
    overviewNotice({ syncedOn, today: TODAY, recent: { rides, unmeasured } });

  it('says nothing over figures that can stand for themselves', () => {
    assert.equal(blind(20, 2), null);
    assert.equal(blind(0, 0), null);
  });

  it('says the figures rest on assumed rest when the data is old', () => {
    assert.deepEqual(blind(20, 2, '2026-10-22'), {
      title: 'No sync for 70 days',
      detail:
        'Every day since 22 Oct counts as rest, so fitness and fatigue read low and form reads high.',
      sync: true,
    });
  });

  it('does not let a gap in the measuring pass for a drop in fitness', () => {
    assert.equal(blind(36, 34)?.title, '34 of your last 36 rides are not measured');
    assert.equal(blind(36, 34)?.sync, false);
  });

  it('does not count when it is every one of them', () => {
    assert.equal(blind(33, 33)?.title, 'Your last 33 rides are not measured');
  });

  it('starts at half of the riding, and at more than a ride or two', () => {
    assert.equal(blind(20, 9), null);
    assert.equal(blind(20, 10)?.title, '10 of your last 20 rides are not measured');
    assert.equal(blind(2, 2), null);
  });

  it('puts a missing sync first', () => {
    assert.equal(blind(36, 34, '2026-10-22')?.title, 'No sync for 70 days');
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

  it('names what the year is held against, or that there is nothing', () => {
    assert.equal(
      seasonBase(seasonPair([season(2026, 1200), season(2025, 1000)], 2026)),
      'on 2025 by this day',
    );
    assert.equal(seasonBase(seasonPair([], 2027)), 'Nothing by this day in 2026');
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
