import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type Database from 'better-sqlite3';
import { addDays } from '../calc/load.js';
import { openDatabase } from '../db/index.js';
import type { ActivityListItem, SearchOptions } from '../garmin/client.js';
import { lastSyncFinished, listActivities, upsertFromList } from './import.js';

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
