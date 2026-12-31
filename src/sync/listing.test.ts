import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type Database from 'better-sqlite3';
import { addDays } from '../calc/load.js';
import { openDatabase } from '../db/index.js';
import {
  GarminApiError,
  type ActivityDetail,
  type ActivityListItem,
  type SearchOptions,
} from '../garmin/client.js';
import type { SyncStep } from './progress.js';
import { fetchDetails, lastSyncFinished, listActivities, upsertFromList } from './import.js';

const TODAY = '2026-12-31';

/** A history at Garmin, newest first, and how many pages of it were asked for. */
function garmin(count: number, perDay = 1) {
  const items = Array.from(
    { length: count },
    (_, i) =>
      ({
        activityId: 10_000 - i,
        activityName: `Ride ${i}`,
        startTimeLocal: `${addDays(TODAY, -Math.floor(i / perDay))} 09:00:00`,
        activityType: { typeKey: 'road_biking', typeId: 10, parentTypeId: 2 },
      }) as unknown as ActivityListItem,
  );
  const asked: number[] = [];
  const search = async ({ start = 0, limit = 20 }: SearchOptions = {}) => {
    asked.push(start);
    return items.slice(start, start + limit);
  };
  return { items, asked, search };
}

const store = (database: Database.Database, items: ActivityListItem[]) =>
  items.forEach((item) => upsertFromList(item, database));

const run = (database: Database.Database, status: string) =>
  database
    .prepare(`INSERT INTO sync_run (started_at, mode, status) VALUES ('2026-12-31', 'incremental', ?)`)
    .run(status);

describe('listActivities', () => {
  it('stops at a page with nothing new once it has looked back 30 days', async () => {
    const { items, asked, search } = garmin(200);
    const database = openDatabase(':memory:');
    store(database, items);

    const seen = await listActivities({ everything: false, day: TODAY }, database, search);

    assert.deepEqual(asked, [0]);
    assert.deepEqual(seen, { seen: 50, added: 0, updated: 50 });
  });

  it('looks back 30 days, not 50 activities, for somebody who trains three times a day', async () => {
    const { items, asked, search } = garmin(200, 3);
    const database = openDatabase(':memory:');
    store(database, items);
    const corrected = items[60]!;
    corrected.activityType = { typeKey: 'running', typeId: 1, parentTypeId: 17 } as never;

    await listActivities({ everything: false, day: TODAY }, database, search);

    assert.deepEqual(asked, [0, 50]);
    assert.equal(
      database.prepare('SELECT 1 FROM ride WHERE activity_id = ?').get(corrected.activityId),
      undefined,
    );
  });

  it('goes to the end when asked for everything, past pages it already knows', async () => {
    const { items, search } = garmin(170);
    const database = openDatabase(':memory:');
    store(database, items.slice(0, 100));

    const seen = await listActivities({ everything: true, day: TODAY }, database, search);

    assert.deepEqual(seen, { seen: 170, added: 70, updated: 100 });
  });
});

describe('lastSyncFinished', () => {
  it('is true only when the last sync ended well, so one that was cut off is not built upon', () => {
    const database = openDatabase(':memory:');
    assert.equal(lastSyncFinished(database), false);
    run(database, 'ok');
    assert.equal(lastSyncFinished(database), true);
    run(database, 'failed');
    assert.equal(lastSyncFinished(database), false);
    run(database, 'ok');
    run(database, 'running');
    assert.equal(lastSyncFinished(database), false);
  });
});

const detail = { summaryDTO: { activityTrainingLoad: 80 } } as unknown as ActivityDetail;

describe('a ride whose details Garmin does not give', () => {
  const failing = (status: number, ids: number[]) => async (id: number) => {
    if (ids.includes(id)) throw new GarminApiError(status, `/activity/${id}`, '');
    return detail;
  };
  const left = (database: Database.Database) =>
    database.prepare('SELECT COUNT(*) FROM ride WHERE detail_fetched = 0').pluck().get();

  it('does not keep the rest of the history out, and is asked for again next time', async () => {
    for (const status of [404, 500]) {
      const database = openDatabase(':memory:');
      store(database, garmin(5).items);
      const result = await fetchDetails(() => {}, database, failing(status, [9_998]));
      assert.deepEqual(result, { fetched: 4, skipped: 1 });
      assert.equal(left(database), 1);
      assert.deepEqual(await fetchDetails(() => {}, database, failing(status, [])), { fetched: 1, skipped: 0 });
    }
  });

  it('is no reason to go on when Garmin itself is down', async () => {
    const database = openDatabase(':memory:');
    const { items } = garmin(50);
    store(database, items);
    let asked = 0;
    const down = async () => {
      asked += 1;
      throw new GarminApiError(503, '/activity', '');
    };
    await assert.rejects(fetchDetails(() => {}, database, down), /503/);
    assert.equal(asked, 5);
  });

  it('stops at once without a connection, a key or any more requests', async () => {
    for (const error of [new TypeError('fetch failed'), new GarminApiError(401, '/', ''), new GarminApiError(429, '/', '')]) {
      const database = openDatabase(':memory:');
      store(database, garmin(5).items);
      let asked = 0;
      await assert.rejects(
        fetchDetails(() => {}, database, async () => {
          asked += 1;
          throw error;
        }),
      );
      assert.equal(asked, 1, error.message);
    }
  });
});

describe('how far an import has come', () => {
  it('counts what the list has given, without a total nobody knows yet', async () => {
    const steps: SyncStep[] = [];
    const { search } = garmin(120);
    await listActivities(
      { everything: true, day: TODAY, onStep: (step) => steps.push(step) },
      openDatabase(':memory:'),
      search,
    );
    assert.deepEqual(steps, [
      { step: 'list', done: 50, total: null },
      { step: 'list', done: 100, total: null },
      { step: 'list', done: 120, total: null },
    ]);
  });

  it('counts the rides whose details are in, from none to all', async () => {
    const database = openDatabase(':memory:');
    store(database, garmin(3).items);
    const steps: SyncStep[] = [];
    const { fetched, skipped } = await fetchDetails((step) => steps.push(step), database, async () => detail);

    assert.deepEqual([fetched, skipped], [3, 0]);
    assert.deepEqual(
      steps.map(({ done, total }) => [done, total]),
      [[0, 3], [1, 3], [2, 3], [3, 3]],
    );
    assert.equal(database.prepare('SELECT SUM(activity_training_load) FROM ride').pluck().get(), 240);
  });

  it('goes on counting from what is here when a first import is taken up again', async () => {
    const database = openDatabase(':memory:');
    store(database, garmin(5).items);
    await assert.rejects(
      fetchDetails(() => {}, database, async (id) => {
        if (id === 9_998) throw new TypeError('fetch failed');
        return detail;
      }),
    );
    const counts = async () => {
      const steps: SyncStep[] = [];
      await fetchDetails((step) => steps.push(step), database, async () => detail);
      return steps.map(({ done, total }) => [done, total]);
    };
    assert.deepEqual(await counts(), [[2, 5], [3, 5], [4, 5], [5, 5]]);

    /* Later on, one new ride is one ride and not the last of a whole history. */
    run(database, 'ok');
    upsertFromList({ ...garmin(1).items[0]!, activityId: 20_000 }, database);
    assert.deepEqual(await counts(), [[0, 1], [1, 1]]);
  });

  it('says nothing of rides when there are none to fetch', async () => {
    const steps: SyncStep[] = [];
    await fetchDetails((step) => steps.push(step), openDatabase(':memory:'), async () => null);
    assert.deepEqual(steps, []);
  });
});
