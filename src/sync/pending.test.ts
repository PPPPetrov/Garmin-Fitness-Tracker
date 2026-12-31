import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type Database from 'better-sqlite3';
import { openDatabase } from '../db/index.js';
import type { ActivityListItem } from '../garmin/client.js';
import { pendingFiles } from './fit.js';
import { pendingDetails, upsertFromList } from './import.js';

const RUNNING = { typeKey: 'running', typeId: 1, parentTypeId: 17 };
const ROAD = { typeKey: 'road_biking', typeId: 10, parentTypeId: 2 };
const GRAVEL = { typeKey: 'gravel_cycling', typeId: 143, parentTypeId: 2 };

const listed = (activityId: number, activityType?: typeof RUNNING) =>
  ({
    activityId,
    activityName: 'Morning',
    startTimeLocal: '2026-06-01 09:00:00',
    duration: 3600,
    distance: 10_000,
    avgPower: 250,
    ...(activityType && { activityType }),
  }) as unknown as ActivityListItem;

const typeOf = (database: Database.Database, id: number) =>
  database.prepare('SELECT activity_type FROM ride WHERE activity_id = ?').pluck().get(id);

describe('what a sync still has to fetch', () => {
  it('is the details and the files of rides, and never those of another sport', () => {
    const database = openDatabase(':memory:');
    upsertFromList(listed(1, ROAD), database);
    upsertFromList(listed(2, RUNNING), database);

    assert.deepEqual(pendingDetails(database), [1]);
    assert.deepEqual(pendingFiles(database), [{ activity_id: 1, avg_power: 250 }]);
  });
});

describe('an activity whose type is corrected in Garmin', () => {
  it('enters the rides when it turns out to be one, and its details are fetched', () => {
    const database = openDatabase(':memory:');
    upsertFromList(listed(1, RUNNING), database);
    assert.equal(typeOf(database, 1), undefined);

    assert.equal(upsertFromList(listed(1, GRAVEL), database), 'updated');
    assert.equal(typeOf(database, 1), 'gravel_cycling');
    assert.deepEqual(pendingDetails(database), [1]);
  });

  it('leaves the rides when it was never one', () => {
    const database = openDatabase(':memory:');
    upsertFromList(listed(1, ROAD), database);
    upsertFromList(listed(1, RUNNING), database);
    assert.equal(typeOf(database, 1), undefined);
  });

  it('keeps the type it had when Garmin sends none', () => {
    const database = openDatabase(':memory:');
    upsertFromList(listed(1, ROAD), database);
    upsertFromList(listed(1), database);
    assert.equal(typeOf(database, 1), 'road_biking');
  });
});
