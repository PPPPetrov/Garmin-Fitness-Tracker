import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Status } from './api';
import { createSyncFollower, type SyncApi } from './syncFollower';

const at = (finished_at: string | null, syncing = false): Status => ({
  coverage: { start: '2022-10-12', end: '2026-12-31', total: 471 },
  fieldCoverage: { total: 471, withLoad: 0, withTss: 0, estimatedLoad: 0, unmeasuredLoad: 0 },
  otherSports: 0,
  lastSync: { finished_at, status: syncing ? 'running' : 'ok' },
  syncedOn: '2026-12-31',
  syncing,
  progress: null,
  key: 'ok',
  timeZone: 'Europe/Athens',
});
const DONE = at('10:00');
const SYNCING = at(null, true);
const DONE_LATER = at('12:00');
const DOWN = new Error('fetch failed');

/**
 * A server that answers from lists, and a log of everything asked and announced, in order.
 * The last status is repeated, as a server at rest would.
 */
function page({
  auto = [],
  statuses,
  press = [],
}: {
  auto?: (boolean | Error)[];
  statuses: (Status | Error)[];
  press?: (Error | null)[];
}) {
  const log: string[] = [];
  const answer = async <T>(value: T | Error): Promise<T> => {
    if (value instanceof Error) throw value;
    return value;
  };
  const api: SyncApi = {
    requestAuto: () => {
      log.push('auto?');
      return answer(auto.shift() ?? false);
    },
    requestSync: async () => {
      log.push('press');
      const problem = press.shift();
      if (problem) throw problem;
    },
    readStatus: () => answer(statuses.length > 1 ? statuses.shift()! : statuses[0]!),
  };
  const follower = createSyncFollower(api, {
    onStatus: (status) => log.push(status.syncing ? 'syncing' : 'at rest'),
    onNewData: () => log.push('new data'),
    onSilence: () => log.push('silence'),
    pause: async () => {},
  });
  const count = (entry: string) => log.filter((e) => e === entry).length;
  return { follower, log, count, statuses };
}

describe('createSyncFollower, opening the app', () => {
  it('reads the status once and announces nothing when no sync is due', async () => {
    const { follower, log } = page({ statuses: [DONE] });
    await follower.open();
    assert.deepEqual(log, ['auto?', 'at rest']);
  });

  it('follows a sync it started and announces new data once, after the last status', async () => {
    const { follower, log } = page({ auto: [true], statuses: [SYNCING, SYNCING, DONE] });
    await follower.open();
    assert.deepEqual(log, ['auto?', 'syncing', 'syncing', 'at rest', 'new data']);
  });

  it('joins a sync started somewhere else', async () => {
    const { follower, log } = page({ auto: [false], statuses: [SYNCING, DONE] });
    await follower.open();
    assert.deepEqual(log, ['auto?', 'syncing', 'at rest', 'new data']);
  });

  it('announces a sync that ended while the page was in the background, once', async () => {
    const { follower, count } = page({ statuses: [DONE, DONE_LATER, DONE_LATER] });
    await follower.open();
    assert.equal(count('new data'), 0);
    await follower.open();
    assert.equal(count('new data'), 1);
    await follower.open();
    assert.equal(count('new data'), 1);
  });

  it('announces a sync too quick to be seen running', async () => {
    const { follower, count } = page({ auto: [true], statuses: [DONE] });
    await follower.open();
    assert.equal(count('new data'), 1);
  });

  it('asks once when opened twice at the same moment', async () => {
    const { follower, count } = page({ auto: [true], statuses: [SYNCING, DONE] });
    await Promise.all([follower.open(), follower.open()]);
    assert.equal(count('auto?'), 1);
    assert.equal(count('new data'), 1);
  });

  it('asks again when the status cannot be read during a sync', async () => {
    const { follower, log } = page({ auto: [true], statuses: [SYNCING, DOWN, DOWN, DONE] });
    await follower.open();
    assert.deepEqual(log, ['auto?', 'syncing', 'at rest', 'new data']);
  });

  it('says so once when the server stays away during a sync, and still waits for it', async () => {
    const { follower, log } = page({
      auto: [true],
      statuses: [SYNCING, DOWN, DOWN, DOWN, DOWN, DOWN, SYNCING, DONE],
    });
    await follower.open();
    assert.deepEqual(log, ['auto?', 'syncing', 'silence', 'syncing', 'at rest', 'new data']);
  });

  it('gives up quietly when the server does not answer, and works the next time', async () => {
    const { follower, log } = page({ auto: [DOWN, true], statuses: [DOWN, DONE] });
    await follower.open();
    assert.deepEqual(log, ['auto?']);
    await follower.open();
    assert.deepEqual(log, ['auto?', 'auto?', 'at rest', 'new data']);
  });
});

describe('createSyncFollower, opening the app before the server is up', () => {
  it('has the screens read again once it answers, and only once', async () => {
    const { follower, log } = page({ auto: [DOWN], statuses: [DOWN, DONE] });
    await follower.open();
    assert.deepEqual(log, ['auto?']);
    await follower.open();
    assert.deepEqual(log, ['auto?', 'auto?', 'at rest', 'new data']);
    await follower.open();
    assert.deepEqual(log, ['auto?', 'auto?', 'at rest', 'new data', 'auto?', 'at rest']);
  });
});

describe('createSyncFollower, the button', () => {
  it('follows the sync to its end', async () => {
    const { follower, log } = page({ statuses: [SYNCING, DONE] });
    await follower.press();
    assert.deepEqual(log, ['press', 'syncing', 'at rest', 'new data']);
  });

  it('follows a press made while the opening check is still under way', async () => {
    const { follower, log, count } = page({ statuses: [DONE, SYNCING, DONE_LATER] });
    await Promise.all([follower.open(), follower.press()]);
    assert.equal(count('press'), 1);
    assert.equal(count('syncing'), 1);
    assert.equal(log.at(-1), 'new data');
  });

  it('says so when a sync could not be started, and announces nothing', async () => {
    const { follower, log } = page({
      statuses: [DONE],
      press: [new Error('Sync could not be started.')],
    });
    await assert.rejects(follower.press(), /^Error: Sync could not be started\.$/);
    assert.deepEqual(log, ['press']);
    await follower.press();
    assert.deepEqual(log, ['press', 'press', 'at rest', 'new data']);
  });
});
