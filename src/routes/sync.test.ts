import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openDatabase } from '../db/index.js';
import { syncRoutes } from './sync.js';

const NOW = new Date('2026-12-31T12:00:00.000Z');
const MINUTE = 60_000;

/** The routes over one recorded attempt, and a runner that only counts how often it is started. */
function routes(
  attempt: { minutesAgo: number; status: 'ok' | 'failed' | 'running' } | null,
  options: { enabled?: boolean; keyWorks?: boolean; running?: boolean } = {},
) {
  const database = openDatabase(':memory:');
  if (attempt) {
    database
      .prepare(`INSERT INTO sync_run (started_at, mode, status) VALUES (?, 'incremental', ?)`)
      .run(new Date(NOW.getTime() - attempt.minutesAgo * MINUTE).toISOString(), attempt.status);
  }
  const { enabled = true, keyWorks = true, running = false } = options;
  let starts = 0;
  const app = syncRoutes({
    runner: {
      isRunning: () => running,
      start: () => {
        if (running) return null;
        starts += 1;
        return Promise.resolve();
      },
    },
    getDb: () => database,
    getNow: () => NOW,
    enabled,
    keyWorks: () => keyWorks,
  });
  return { app, starts: () => starts };
}

describe('POST /api/sync/auto', () => {
  it('starts a sync when one is due', async () => {
    const { app, starts } = routes({ minutesAgo: 120, status: 'ok' });
    const response = await app.request('/auto', { method: 'POST' });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { started: true });
    assert.equal(starts(), 1);
  });

  it('leaves a recent attempt alone, failed or not', async () => {
    for (const status of ['ok', 'failed', 'running'] as const) {
      const { app, starts } = routes({ minutesAgo: 10, status });
      const response = await app.request('/auto', { method: 'POST' });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { started: false }, status);
      assert.equal(starts(), 0, status);
    }
  });

  it('tries again after a sync the server never finished', async () => {
    const { app, starts } = routes({ minutesAgo: 120, status: 'running' });
    assert.deepEqual(await (await app.request('/auto', { method: 'POST' })).json(), { started: true });
    assert.equal(starts(), 1);
  });

  it('starts nothing without a key that works, when turned off, or beside a sync already running', async () => {
    for (const options of [{ keyWorks: false }, { enabled: false }, { running: true }]) {
      const { app, starts } = routes({ minutesAgo: 120, status: 'ok' }, options);
      const response = await app.request('/auto', { method: 'POST' });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { started: false }, JSON.stringify(options));
      assert.equal(starts(), 0, JSON.stringify(options));
    }
  });
});

it('starts by itself once a key is there, without a restart', async () => {
  let works = false;
  let starts = 0;
  const app = syncRoutes({
    runner: { isRunning: () => false, start: () => ((starts += 1), Promise.resolve()) },
    getDb: () => openDatabase(':memory:'),
    enabled: true,
    keyWorks: () => works,
  });
  await app.request('/auto', { method: 'POST' });
  assert.equal(starts, 0);
  works = true;
  await app.request('/auto', { method: 'POST' });
  assert.equal(starts, 1);
});

describe('POST /api/sync', () => {
  it('starts whatever the hour says, and when automatic syncs are off', async () => {
    const { app, starts } = routes({ minutesAgo: 1, status: 'ok' }, { enabled: false });
    const response = await app.request('/', { method: 'POST' });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { started: true });
    assert.equal(starts(), 1);
  });

  it('answers 409 while a sync is running', async () => {
    const { app } = routes(null, { running: true });
    const response = await app.request('/', { method: 'POST' });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { started: false, reason: 'A sync is already running' });
  });
});

it('reading starts nothing', async () => {
  const { app, starts } = routes({ minutesAgo: 120, status: 'ok' });
  assert.equal((await app.request('/')).status, 404);
  assert.equal((await app.request('/auto')).status, 404);
  assert.equal(starts(), 0);
});
