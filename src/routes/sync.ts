import type Database from 'better-sqlite3';
import { Hono } from 'hono';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { autoSyncDue, lastAttemptAt } from '../sync/auto.js';
import type { SyncRunner } from '../sync/runner.js';

/**
 * The two ways to start a sync: the button, and the page asking when it is opened.
 *
 * Their own Hono app, like the planning routes, so a test can call them without importing
 * server.ts. Both are POST: reading the dashboard never spends the Garmin key.
 */
export function syncRoutes({
  runner,
  getDb = db,
  getNow = () => new Date(),
  enabled = config.autoSync,
  hasKey = config.hasApiKey,
}: {
  runner: Pick<SyncRunner, 'isRunning' | 'start'>;
  getDb?: () => Database.Database;
  getNow?: () => Date;
  enabled?: boolean;
  hasKey?: boolean;
}): Hono {
  const app = new Hono();

  app.post('/', (c) => {
    if (!runner.start()) return c.json({ started: false, reason: 'A sync is already running' }, 409);
    return c.json({ started: true });
  });

  app.post('/auto', (c) => {
    const due = autoSyncDue({
      enabled,
      hasKey,
      running: runner.isRunning(),
      lastAttempt: lastAttemptAt(getDb()),
      now: getNow(),
    });
    return c.json({ started: due && runner.start() !== null });
  });

  return app;
}
