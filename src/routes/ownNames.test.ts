import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Hono } from 'hono';
import { addDays } from '../calc/load.js';
import { readPlan } from '../calc/planning.js';
import { openDatabase } from '../db/index.js';
import { csvStyle } from '../export/csv.js';
import { exportRoutes } from './export.js';
import { ownNamesOnly, ownWritesOnly } from './ownNames.js';
import { planningRoutes } from './planning.js';
import { syncRoutes } from './sync.js';

const TODAY = '2026-10-25';

/** The real routes behind the two checks, as server.ts puts them, with a runner that only counts. */
function setup() {
  const database = openDatabase(':memory:');
  const seen = { starts: 0, passed: 0 };
  const app = new Hono();
  app.use('/api/*', ownNamesOnly, ownWritesOnly);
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
      keyWorks: () => true,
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

/** Every way to change something, and the question a browser asks before some of them. */
const WRITES: [path: string, init: RequestInit][] = [
  ['/api/sync', { method: 'POST' }],
  ['/api/sync/auto', { method: 'POST' }],
  ['/api/planning', savePlan],
  ['/api/planning', { method: 'DELETE' }],
  ['/api/planning', { method: 'OPTIONS' }],
];

/** The request as a browser sends it from a page of `origin`, straight to the API's own port. */
function fromPage(app: Hono, origin: string, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('Origin', origin);
  return app.request(`http://127.0.0.1:8787${path}`, { ...init, headers });
}

describe('a write from a page of another site', () => {
  it('is refused on every route, before anything else runs', async () => {
    const { app, database, seen } = setup();
    for (const [path, init] of WRITES) {
      const what = `${init.method} ${path}`;
      const response = await fromPage(app, 'https://site.example', path, init);
      assert.equal(response.status, 403, what);
      assert.deepEqual(
        await response.json(),
        { error: 'Only a page opened from this computer can change anything here.' },
        what,
      );
    }
    assert.deepEqual(seen, { starts: 0, passed: 0 });
    assert.equal(readPlan(database), null);
  });

  it('leaves the saved plan alone when it asks to remove it', async () => {
    const { app, database } = setup();
    await app.request('http://localhost:8787/api/planning', savePlan);
    await fromPage(app, 'https://site.example', '/api/planning', { method: 'DELETE' });
    assert.equal(readPlan(database)?.name, 'Gran fondo');
  });

  it('is not let in for hiding its name or looking like one of ours', async () => {
    const { app, seen } = setup();
    // "null" is what a browser sends for a page that asks not to be named, or a sandboxed frame.
    for (const origin of [
      'null',
      '',
      'localhost',
      'http://localhost.site.example',
      'http://127.0.0.1.site.example:5273',
      'http://localhost@site.example',
      'http://192.168.1.20:5273',
    ]) {
      const response = await fromPage(app, origin, '/api/sync', { method: 'POST' });
      assert.equal(response.status, 403, origin);
    }
    assert.equal(seen.starts, 0);
  });

  it('is the only thing refused: a read is still answered', async () => {
    const { app } = setup();
    for (const method of ['GET', 'HEAD']) {
      const response = await fromPage(app, 'https://site.example', '/api/planning', { method });
      assert.equal(response.status, 200, method);
    }
  });
});

describe('a write from a page of this computer', () => {
  it('is let in from any port, whichever of its names the page was opened by', async () => {
    for (const origin of ['http://localhost:5273', 'http://127.0.0.1:5283', 'http://[::1]:5273', 'http://localhost']) {
      const { app, database, seen } = setup();
      assert.equal((await fromPage(app, origin, '/api/sync', { method: 'POST' })).status, 200, origin);
      assert.equal((await fromPage(app, origin, '/api/sync/auto', { method: 'POST' })).status, 200, origin);
      assert.equal((await fromPage(app, origin, '/api/planning', savePlan)).status, 200, origin);
      assert.equal(seen.starts, 2, origin);
      assert.equal(readPlan(database)?.name, 'Gran fondo', origin);
      assert.equal((await fromPage(app, origin, '/api/planning', { method: 'DELETE' })).status, 204, origin);
    }
  });
});
