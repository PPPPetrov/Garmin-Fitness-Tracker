import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Season } from '../api';
import { freshness, isStale, noRidesNote, overviewHeadline, seasonPair } from './overviewCopy';

const TODAY = '2026-12-31';
const base = {
  fitness: 73,
  change: 33,
  form: 40,
  band: 'freshest' as const,
  syncedOn: TODAY,
  recent: { rides: 20, unmeasured: 2, estimated: 0 },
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

  it('names the day the data stops when it is old', () => {
    const old = freshness({ ...synced, syncedOn: '2026-10-22' }, TODAY);
    assert.match(old.text, /^Data to 22 Oct/);
    assert.equal(old.warn, true);
  });

  it('says so before the first sync', () => {
    const never = { syncing: false, syncedOn: null, lastSync: null };
    assert.deepEqual(freshness(never, TODAY), { text: 'Never synced', warn: false });
  });
});

describe('overviewHeadline', () => {
  it('leads with fitness against last year', () => {
    assert.deepEqual(overviewHeadline(base), {
      title: 'Fitness 73, up 33 on last year',
      detail: 'Form +40 sits in your freshest fifth.',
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
    assert.equal(overviewHeadline({ ...base, fitness: null }).title, 'No rides yet');
  });

  it('leaves the band out while the history is warming up', () => {
    assert.equal(overviewHeadline({ ...base, band: null }).detail, 'Form +40.');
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
    overviewHeadline({ ...base, fitness: 16, change: -24, form: 12, recent: { rides, unmeasured, estimated: 0 } });

  it('does not call a drop in fitness what is a gap in the measuring', () => {
    assert.deepEqual(blind(36, 34), {
      title: '34 of your last 36 rides are not measured',
      detail:
        'They have no heart rate, so fitness 16 and form +12 leave out most of their work.',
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
      recent: { rides: 36, unmeasured: 34, estimated: 0 },
    });
    assert.equal(title, 'No sync for 70 days');
  });
});

describe('overviewHeadline with rides estimated from power', () => {
  const guessed = (rides: number, estimated: number, unmeasured = 0) =>
    overviewHeadline({ ...base, recent: { rides, estimated, unmeasured } });

  it('gives the finding, and says what it rests on', () => {
    assert.deepEqual(guessed(33, 30), {
      title: 'Fitness 73, up 33 on last year',
      detail:
        'Form +40 sits in your freshest fifth. 30 of your last 33 rides are estimated from power.',
    });
  });

  it('does not count when it is every one of them', () => {
    assert.match(guessed(33, 33).detail, / Your last 33 rides are estimated from power\.$/);
  });

  it('leaves it out while most of the riding is measured', () => {
    assert.doesNotMatch(guessed(33, 10).detail, /estimated/);
    assert.doesNotMatch(guessed(4, 4).detail, /estimated/);
  });

  it('still leads with the gap when most rides have no load at all', () => {
    assert.equal(guessed(30, 10, 20).title, '20 of your last 30 rides are not measured');
  });
});
