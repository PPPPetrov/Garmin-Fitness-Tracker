import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Hono } from 'hono';
import { addDays } from '../calc/load.js';
import { readPlan } from '../calc/planning.js';
import { openDatabase } from '../db/index.js';
import { csvStyle } from '../export/csv.js';
import { exportRoutes } from './export.js';
import { ownNamesOnly } from './ownNames.js';
import { planningRoutes } from './planning.js';
import { syncRoutes } from './sync.js';

const TODAY = '2026-10-25';

/** The real routes behind the check, as server.ts puts them, with a runner that only counts. */
function setup() {
  const database = openDatabase(':memory:');
  const seen = { starts: 0, passed: 0 };
  const app = new Hono();
  app.use('/api/*', ownNamesOnly);
  app.use('/api/*', async (_c, next) => {
    seen.passed += 1;
    await next();
  });
  app.route('/api/planning', planningRoutes(() => database, () => TODAY));
  app.route('/api/export', exportRoutes(() => database, () => TODAY, csvStyle('.')));
  app.route(
    '/api/sync',
    syncRoutes({
      runner: {
        isRunning: () => false,
        start: () => {
          seen.starts += 1;
          return Promise.resolve();
        },
      },
      getDb: () => database,
      enabled: true,
      hasKey: true,
    }),
  );
  return { app, database, seen };
}

const savePlan = {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    name: 'Gran fondo',
    eventDate: addDays(TODAY, 21),
    switchDate: addDays(TODAY, 7),
    beforePct: 50,
    afterPct: 0,
  }),
};

const REQUESTS: [path: string, init?: RequestInit][] = [
  ['/api/planning'],
  ['/api/export/rides.csv'],
  ['/api/export/database'],
  ['/api/planning', savePlan],
  ['/api/sync', { method: 'POST' }],
  ['/api/sync/auto', { method: 'POST' }],
];

describe('a request by a name that is not this computer’s', () => {
  it('is refused on every route, before anything else runs', async () => {
    const { app, database, seen } = setup();
    for (const [path, init] of REQUESTS) {
      const what = `${init?.method ?? 'GET'} ${path}`;
      const response = await app.request(`http://site.example:8787${path}`, init);
      assert.equal(response.status, 403, what);
      assert.deepEqual(
        await response.json(),
        { error: 'This app is only for this computer. Open it as localhost.' },
        what,
      );
    }
    assert.deepEqual(seen, { starts: 0, passed: 0 });
    assert.equal(readPlan(database), null);
  });

  it('is not let in for looking like one of them', async () => {
    const { app } = setup();
    for (const host of ['localhost.site.example', '127.0.0.1.site.example', 'notlocalhost', '192.168.1.20']) {
      assert.equal((await app.request(`http://${host}/api/planning`)).status, 403, host);
    }
  });
});

describe('a request by one of this computer’s own names', () => {
  it('reaches every route, on any port', async () => {
    for (const host of ['localhost', 'localhost:5273', '127.0.0.1:8787', '[::1]:8787']) {
      const { app, database, seen } = setup();
      for (const [path, init] of REQUESTS) {
        const response = await app.request(`http://${host}${path}`, init);
        assert.equal(response.status, 200, `${host}: ${init?.method ?? 'GET'} ${path}`);
      }
      assert.equal(seen.starts, 2, host);
      assert.equal(readPlan(database)?.name, 'Gran fondo', host);
    }
  });
});
